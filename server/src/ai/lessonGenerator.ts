import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { env } from '../config/env.js';
import {
  getCourseById,
  slugifyTopic,
  updateCourseConfig,
  type CourseTopicRecord,
  type CourseWithTopics,
  type ExtractedImageRef,
} from '../db/courseRepo.js';
import {
  getLessonById,
  insertPlannedLessons,
  listLessonsByCourse,
  updateLessonContentMeta,
  type LessonView,
} from '../db/lessonRepo.js';
import {
  extractPdfRange,
  sliceMarkdownByPageRange,
} from '../extractor/pdfExtractor.js';
import { computeInitialScheduleIso } from '../scheduler/scheduleMath.js';
import { getStorage } from '../storage/cloudinaryStorage.js';
import {
  extractJsonFromModelText,
  generateWithGemini,
} from './geminiClient.js';

export interface LoadedCourseMaterial {
  slicedMarkdown: string;
  pageMap: Map<number, string>;
  includedPages: number[];
}

const activeCourseGenerations = new Set<string>();

export function isCourseGenerating(courseId: string): boolean {
  return activeCourseGenerations.has(courseId);
}

export async function loadAuthoritativeMaterial(
  course: CourseWithTopics,
  forceReextract: boolean = false
): Promise<LoadedCourseMaterial> {
  const storage = getStorage();
  let rawMarkdown = '';

  if (course.source_type === 'pdf') {
    if (!forceReextract && course.extracted_md_public_id) {
      rawMarkdown = await storage.fetchRawText({
        publicId: course.extracted_md_public_id,
        resourceType: 'raw',
      });
    } else {
      const workDir = fs.mkdtempSync(
        path.join(os.tmpdir(), `course-extract-${course.id}-`)
      );
      const localPdfPath = path.join(workDir, 'source.pdf');
      const localExtractDir = path.join(workDir, 'out');

      try {
        await storage.downloadAssetToFile({
          publicId: course.source_public_id,
          resourceType: 'raw',
          destPath: localPdfPath,
        });

        const extracted = await extractPdfRange(
          localPdfPath,
          localExtractDir,
          course.start_page,
          course.end_page
        );
        rawMarkdown = extracted.markdown;

        const uploadedMd = await storage.uploadRawBuffer({
          content: rawMarkdown,
          folder: `extracted/${course.id}`,
          filename: `p${course.start_page}-${course.end_page}_book.md`,
        });

        // Upload any raster/vector images produced by extract.py into Cloudinary images/
        const imagesDir = path.join(localExtractDir, 'images');
        const imageRefs: ExtractedImageRef[] = [];
        if (fs.existsSync(imagesDir)) {
          const files = fs.readdirSync(imagesDir);
          for (const file of files) {
            const imgPath = path.join(imagesDir, file);
            if (!fs.statSync(imgPath).isFile()) continue;
            const uploadedImg = await storage.uploadImageFromFile({
              filePath: imgPath,
              folder: `images/${course.id}`,
              filename: file,
            });
            imageRefs.push({
              filename: file,
              public_id: uploadedImg.publicId,
              resource_type: 'image',
              url: uploadedImg.url,
            });
          }
        }

        await updateCourseConfig(course.id, {
          extracted_md_public_id: uploadedMd.publicId,
          extracted_md_resource_type: uploadedMd.resourceType,
          extracted_md_url: uploadedMd.url,
          extracted_images: imageRefs,
        });
      } finally {
        fs.rmSync(workDir, { recursive: true, force: true });
      }
    }
  } else {
    rawMarkdown = await storage.fetchRawText({
      publicId: course.source_public_id,
      resourceType: 'raw',
    });
  }

  const sliced = sliceMarkdownByPageRange(
    rawMarkdown,
    course.start_page,
    course.end_page
  );

  if (!sliced.slicedMarkdown.trim()) {
    throw new Error(
      `No extractable course content found in pages ${course.start_page}-${course.end_page}.`
    );
  }

  return sliced;
}

export interface DetectedCourseTopic {
  course_topic_name: string;
  topic_slug: string;
  rationale: string;
}

export async function detectTopicsFromCourseMaterial(
  course: CourseWithTopics
): Promise<DetectedCourseTopic[]> {
  const material = await loadAuthoritativeMaterial(course);

  const systemInstruction = [
    'You are an instructional curriculum analyst.',
    'Identify the major course topics present in the provided authoritative course outline.',
    'CRITICAL RULES:',
    '- Only extract topics actually present in the provided text.',
    '- Do NOT invent, expand, or add outside syllabus topics.',
    '- Group fine-grained subheadings under clear parent course topics suitable for Telegram forum topics (typically 1 to 10 topics).',
    '- Return strictly valid JSON matching: {"topics": [{"course_topic_name": string, "topic_slug": string, "rationale": string}]}.',
    '- topic_slug must use lowercase letters, numbers, and underscores only (e.g., "html", "css", "responsive_design").',
  ].join('\n');

  const excerpt = material.slicedMarkdown.slice(0, 120000);
  const prompt = `Course Name: ${course.name}\nSelected Pages: ${course.start_page}-${course.end_page}\n\nAuthoritative Course Outline:\n${excerpt}`;

  const raw = await generateWithGemini({
    task: 'generation',
    disableThinking: true,
    systemInstruction,
    prompt,
    responseMimeType: 'application/json',
    temperature: 0.2,
  });

  const parsed = extractJsonFromModelText<{
    topics?: Array<{
      course_topic_name?: string;
      topic_slug?: string;
      rationale?: string;
    }>;
  }>(raw);

  const items = Array.isArray(parsed.topics) ? parsed.topics : [];
  const seen = new Set<string>();
  const out: DetectedCourseTopic[] = [];

  for (const item of items) {
    const name = (item.course_topic_name || '').trim();
    if (!name) continue;
    const slug = slugifyTopic(item.topic_slug || name);
    if (seen.has(slug)) continue;
    seen.add(slug);
    out.push({
      course_topic_name: name,
      topic_slug: slug,
      rationale: (item.rationale || '').trim(),
    });
  }

  if (out.length === 0) {
    throw new Error('Could not detect any topics from the uploaded outline.');
  }

  return out;
}

interface RawPlanLesson {
  study_day: number;
  topic_slug: string;
  title: string;
  source_pages: number[];
  outline_sections: string[];
  learning_objectives: string;
  prerequisite_summary: string;
}

export async function buildCourseLessonPlan(
  course: CourseWithTopics,
  material: LoadedCourseMaterial
): Promise<
  Array<{
    topic_id: string;
    study_day: number;
    topic_day_number: number;
    filename: string;
    title: string;
    source_pages: number[];
    outline_sections: string[];
    learning_objectives: string;
    prerequisite_summary: string;
  }>
> {
  if (course.topics.length === 0) {
    throw new Error('At least one course topic mapping must be configured.');
  }

  const topicListDesc = course.topics
    .map(
      (t) =>
        `- topic_slug: "${t.topic_slug}" | Course Topic Name: "${t.course_topic_name}"`
    )
    .join('\n');

  const systemInstruction = [
    'You are an expert curriculum planner dividing a prepared course outline into daily study lessons.',
    'CRITICAL RULES:',
    '- The uploaded document is the authoritative learning source.',
    '- Do NOT redesign the course or invent additional syllabus topics outside the uploaded material.',
    `- Divide ALL selected material (pages ${material.includedPages[0]}..${material.includedPages[material.includedPages.length - 1]}) across exactly ${course.total_days} study days (study_day 1 to ${course.total_days}).`,
    '- Keep related concepts together, progress naturally from easy to advanced, and balance daily study workloads.',
    '- Assign each lesson to exactly one of the provided topic_slug values.',
    '- Generate one lesson entry per topic per study day (if a study day covers concepts from two configured topics, output two entries for that study_day with distinct topic_slug values).',
    '- Return strictly valid JSON matching:',
    '{"lessons": [{"study_day": number, "topic_slug": string, "title": string, "source_pages": number[], "outline_sections": string[], "learning_objectives": string, "prerequisite_summary": string}]}',
  ].join('\n');

  const prompt = [
    `Course Name: ${course.name}`,
    `Total Study Days: ${course.total_days}`,
    `Available Page Numbers: ${material.includedPages.join(', ')}`,
    'Configured Topics:',
    topicListDesc,
    '',
    'Authoritative Course Material:',
    material.slicedMarkdown.slice(0, 220000),
  ].join('\n');

  const raw = await generateWithGemini({
    task: 'generation',
    systemInstruction,
    prompt,
    responseMimeType: 'application/json',
    temperature: 0.25,
    timeoutMs: 120000,
  });

  const parsed = extractJsonFromModelText<{ lessons?: RawPlanLesson[] }>(raw);
  const rawLessons = Array.isArray(parsed.lessons) ? parsed.lessons : [];
  if (rawLessons.length === 0) {
    throw new Error('Gemini returned an empty study plan.');
  }

  const topicBySlug = new Map<string, CourseTopicRecord>();
  for (const t of course.topics) {
    topicBySlug.set(t.topic_slug.toLowerCase(), t);
  }
  const fallbackTopic = course.topics[0];
  const validPageSet = new Set(material.includedPages);

  const mergedMap = new Map<
    string,
    {
      topic: CourseTopicRecord;
      study_day: number;
      titles: string[];
      source_pages: Set<number>;
      outline_sections: string[];
      learning_objectives: string[];
      prerequisite_summary: string[];
    }
  >();

  for (const item of rawLessons) {
    const studyDay = Math.min(
      course.total_days,
      Math.max(1, Math.round(Number(item.study_day) || 1))
    );
    const topic =
      topicBySlug.get((item.topic_slug || '').trim().toLowerCase()) ||
      fallbackTopic;
    const key = `${studyDay}::${topic.id}`;

    const cleanPages = (Array.isArray(item.source_pages) ? item.source_pages : [])
      .map((p) => Number(p))
      .filter((p) => Number.isInteger(p) && validPageSet.has(p));

    if (!mergedMap.has(key)) {
      mergedMap.set(key, {
        topic,
        study_day: studyDay,
        titles: [],
        source_pages: new Set<number>(),
        outline_sections: [],
        learning_objectives: [],
        prerequisite_summary: [],
      });
    }
    const bucket = mergedMap.get(key)!;
    if (item.title?.trim()) bucket.titles.push(item.title.trim());
    for (const p of cleanPages) bucket.source_pages.add(p);
    if (Array.isArray(item.outline_sections)) {
      for (const sec of item.outline_sections) {
        if (typeof sec === 'string' && sec.trim()) {
          bucket.outline_sections.push(sec.trim());
        }
      }
    }
    if (item.learning_objectives?.trim()) {
      bucket.learning_objectives.push(item.learning_objectives.trim());
    }
    if (item.prerequisite_summary?.trim()) {
      bucket.prerequisite_summary.push(item.prerequisite_summary.trim());
    }
  }

  const orderedEntries = Array.from(mergedMap.values()).sort(
    (a, b) => a.study_day - b.study_day || a.topic.sort_order - b.topic.sort_order
  );

  const topicDayCounters = new Map<string, number>();
  const usedFilenames = new Set<string>();

  return orderedEntries.map((entry) => {
    const nextTopicDay = (topicDayCounters.get(entry.topic.id) || 0) + 1;
    topicDayCounters.set(entry.topic.id, nextTopicDay);

    const dayNumber =
      course.day_numbering_mode === 'course' ? entry.study_day : nextTopicDay;
    let filename = `${entry.topic.topic_slug}${dayNumber}.md`;
    if (usedFilenames.has(filename)) {
      filename = `${entry.topic.topic_slug}${entry.study_day}_${nextTopicDay}.md`;
    }
    usedFilenames.add(filename);

    let pages = Array.from(entry.source_pages).sort((a, b) => a - b);
    if (pages.length === 0) {
      const idx = Math.min(
        material.includedPages.length - 1,
        Math.floor(
          ((entry.study_day - 1) / Math.max(1, course.total_days)) *
            material.includedPages.length
        )
      );
      pages = [material.includedPages[idx]];
    }

    return {
      topic_id: entry.topic.id,
      study_day: entry.study_day,
      topic_day_number: nextTopicDay,
      filename,
      title: entry.titles.join(' & ') || `${entry.topic.course_topic_name} — Day ${dayNumber}`,
      source_pages: pages,
      outline_sections: Array.from(new Set(entry.outline_sections)),
      learning_objectives: entry.learning_objectives.join(' '),
      prerequisite_summary: entry.prerequisite_summary.join(' '),
    };
  });
}

export function enforceNoImagesMarkdown(markdown: string): string {
  return markdown
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function generateSingleLessonMarkdown(
  course: CourseWithTopics,
  lesson: LessonView,
  material: LoadedCourseMaterial,
  priorLessons: LessonView[]
): Promise<string> {
  const pageChunks: string[] = [];
  for (const p of lesson.source_pages) {
    const content = material.pageMap.get(p);
    if (content) {
      pageChunks.push(`<!-- page ${p} -->\n${content}`);
    }
  }
  const authoritativeExcerpt =
    pageChunks.length > 0 ? pageChunks.join('\n\n') : material.slicedMarkdown;

  const priorSummary = priorLessons
    .filter((l) => l.study_day < lesson.study_day)
    .map(
      (l) =>
        `- Day ${l.study_day} (${l.course_topic_name}): ${l.title} [${l.outline_sections.join(', ')}]`
    )
    .join('\n');

  const systemInstruction = [
    'You are an extraordinary technical educator converting an authoritative course outline into a deep, self-contained daily study lesson in Markdown.',
    '',
    'STRICT SOURCE & PEDAGOGY RULES:',
    '- The provided course excerpt is the authoritative learning source. Teach the prepared outline faithfully; do NOT invent extra syllabus topics or deviate from the outline.',
    '- Prioritize genuine understanding over memorization.',
    '- Progress naturally from beginner-friendly intuition to deep technical mastery.',
    '- Avoid unnecessary repetition of prior lessons, shallow definitions, unrelated tangents, and unexplained technical jargon (always define terms before or when introducing them).',
    '',
    'STRICT VISUAL REFERENCE & NO-IMAGE RULES:',
    '- NEVER generate, embed, upload, or reference Markdown images (`![...](...)` is strictly forbidden).',
    '- When a visual diagram or interactive/official documentation reference helps understanding, include a relevant clickable Markdown hyperlink (`[Resource Title](https://...)`) prioritizing MDN Web Docs (`developer.mozilla.org`), W3C (`w3.org`), `web.dev`, or other official technical documentation.',
    '- NEVER invent, guess, or fabricate URLs. If you are not completely certain of a canonical URL, omit the link.',
    '',
    'MANDATORY 10-SECTION TEACHING STRUCTURE (include all 10 clearly headed sections in order):',
    '1. Concept Introduction',
    '2. Simple Explanation (Beginner Level)',
    '3. Detailed Technical Explanation',
    '4. Why the Concept Exists and How It Works',
    '5. Practical Examples and Demonstrations',
    '6. Step-by-Step Breakdowns',
    '7. Comparisons with Related Concepts',
    '8. Exam-Style Questions (Easy, Intermediate, and Advanced — each with Answers and Explanations)',
    '9. Common Mistakes and Misconceptions',
    '10. Important Revision Points',
    '',
    'Output ONLY the complete Markdown lesson document (headings, fenced code blocks with language tags, tables, lists, and verified doc links where helpful).',
  ].join('\n');

  const prompt = [
    `Course: ${course.name}`,
    `Topic: ${lesson.course_topic_name}`,
    `Study Day: ${lesson.study_day} of ${course.total_days}`,
    `Lesson Filename: ${lesson.filename}`,
    `Lesson Title: ${lesson.title}`,
    `Outline Sections Covered: ${lesson.outline_sections.join('; ') || 'See excerpt below'}`,
    `Learning Objectives: ${lesson.learning_objectives || 'Master the concepts in this section'}`,
    lesson.prerequisite_summary
      ? `Prerequisite Context: ${lesson.prerequisite_summary}`
      : '',
    priorSummary ? `Already Covered in Earlier Study Days:\n${priorSummary}` : '',
    '',
    'Authoritative Course Material Excerpt:',
    authoritativeExcerpt.slice(0, 180000),
  ]
    .filter(Boolean)
    .join('\n');

  const rawMarkdown = await generateWithGemini({
    task: 'generation',
    systemInstruction,
    prompt,
    responseMimeType: 'text/plain',
    temperature: 0.35,
    timeoutMs: 120000,
  });

  const cleanMarkdown = enforceNoImagesMarkdown(rawMarkdown);
  if (!cleanMarkdown) {
    throw new Error(`Generated Markdown for ${lesson.filename} was empty.`);
  }

  return `${cleanMarkdown}\n`;
}

export async function regenerateSingleLesson(
  lessonId: string
): Promise<LessonView> {
  const lesson = await getLessonById(lessonId);
  if (!lesson) {
    throw new Error('Lesson not found.');
  }
  const course = await getCourseById(lesson.course_id);
  if (!course) {
    throw new Error('Course not found.');
  }

  await updateLessonContentMeta(lesson.id, {
    status: 'generating',
    last_error: null,
  });

  try {
    const material = await loadAuthoritativeMaterial(course);
    const allLessons = await listLessonsByCourse(course.id);
    const markdown = await generateSingleLessonMarkdown(
      course,
      lesson,
      material,
      allLessons
    );

    const uploaded = await getStorage().uploadRawBuffer({
      content: markdown,
      folder: `lessons/${course.id}`,
      filename: lesson.filename,
    });

    const updated = await updateLessonContentMeta(lesson.id, {
      cloudinary_public_id: uploaded.publicId,
      cloudinary_resource_type: uploaded.resourceType,
      cloudinary_url: uploaded.url,
      has_content: true,
      status: 'ready',
      last_error: null,
      generated_at: new Date().toISOString(),
    });
    return updated!;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await updateLessonContentMeta(lesson.id, {
      status: lesson.has_content ? 'ready' : 'failed',
      last_error: message,
    });
    throw err;
  }
}

export async function generateAndStartCourse(
  courseId: string,
  options: {
    startCourseAfterGeneration: boolean;
    sendFirstDayImmediately: boolean;
    regenerateAll?: boolean;
  }
): Promise<void> {
  if (activeCourseGenerations.has(courseId)) {
    throw new Error('Lesson generation is already in progress for this course.');
  }

  const course = await getCourseById(courseId);
  if (!course) {
    throw new Error('Course not found.');
  }

  activeCourseGenerations.add(courseId);
  const previousStatus = course.status;

  try {
    await updateCourseConfig(courseId, {
      status: 'generating',
      generation_progress:
        course.source_type === 'pdf'
          ? `Extracting PDF pages ${course.start_page}-${course.end_page} with extract.py...`
          : 'Loading and slicing Markdown outline...',
      last_error: null,
    });

    const material = await loadAuthoritativeMaterial(course, false);

    await updateCourseConfig(courseId, {
      generation_progress: `Planning ${course.total_days}-day syllabus with ${env.geminiModel}...`,
    });

    const existingLessons = await listLessonsByCourse(courseId);
    const hasPreservableProgress = existingLessons.some(
      (l) => l.status === 'delivered' || (l.status === 'ready' && l.has_content)
    );

    let lessonsToGenerate: LessonView[];
    if (
      existingLessons.length === 0 ||
      (options.regenerateAll && !existingLessons.some((l) => l.status === 'delivered')) ||
      !hasPreservableProgress
    ) {
      const plan = await buildCourseLessonPlan(course, material);
      lessonsToGenerate = await insertPlannedLessons(courseId, plan, true);
    } else if (options.regenerateAll) {
      const plan = await buildCourseLessonPlan(course, material);
      lessonsToGenerate = await insertPlannedLessons(courseId, plan, true);
    } else {
      lessonsToGenerate = existingLessons;
    }

    const pending = lessonsToGenerate.filter(
      (l) => l.status === 'planned' || l.status === 'failed' || !l.has_content
    );

    const totalCount = lessonsToGenerate.length;
    let completedCount = totalCount - pending.length;

    const queue = [...pending];
    const workerCount = Math.min(4, Math.max(1, queue.length));
    const storage = getStorage();

    async function runWorker(): Promise<void> {
      while (queue.length > 0) {
        const lesson = queue.shift();
        if (!lesson) break;

        await updateLessonContentMeta(lesson.id, {
          status: 'generating',
          last_error: null,
        });
        await updateCourseConfig(courseId, {
          generation_progress: `Generating lesson ${completedCount + 1}/${totalCount}: ${lesson.filename}...`,
        });

        try {
          const markdown = await generateSingleLessonMarkdown(
            course!,
            lesson,
            material,
            lessonsToGenerate
          );
          const uploaded = await storage.uploadRawBuffer({
            content: markdown,
            folder: `lessons/${courseId}`,
            filename: lesson.filename,
          });
          await updateLessonContentMeta(lesson.id, {
            cloudinary_public_id: uploaded.publicId,
            cloudinary_resource_type: uploaded.resourceType,
            cloudinary_url: uploaded.url,
            has_content: true,
            status: 'ready',
            last_error: null,
            generated_at: new Date().toISOString(),
          });
          completedCount += 1;
          await updateCourseConfig(courseId, {
            generation_progress: `Generated ${completedCount}/${totalCount} lessons`,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          await updateLessonContentMeta(lesson.id, {
            status: 'failed',
            last_error: msg,
          });
          throw err;
        }
      }
    }

    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

    const allReadyLessons = await listLessonsByCourse(courseId);
    const nextDue =
      allReadyLessons.find((l) => l.status !== 'delivered')?.study_day ?? null;

    if (options.startCourseAfterGeneration && nextDue !== null) {
      const hasFutureExplicitSchedule =
        !options.sendFirstDayImmediately &&
        Boolean(course.next_delivery_at) &&
        Date.parse(course.next_delivery_at!) > Date.now() + 5000;
      const nextDeliveryAt = hasFutureExplicitSchedule
        ? course.next_delivery_at!
        : computeInitialScheduleIso(
            course.daily_send_time,
            course.timezone,
            options.sendFirstDayImmediately
          );
      await updateCourseConfig(courseId, {
        status: 'active',
        generation_progress: null,
        next_due_day: nextDue,
        next_delivery_at: nextDeliveryAt,
        last_error: null,
      });
    } else if (nextDue === null) {
      await updateCourseConfig(courseId, {
        status: 'completed',
        generation_progress: null,
        next_due_day: null,
        next_delivery_at: null,
        last_error: null,
      });
    } else {
      await updateCourseConfig(courseId, {
        status: previousStatus === 'paused' ? 'paused' : 'ready',
        generation_progress: null,
        next_due_day: nextDue,
        last_error: null,
      });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await updateCourseConfig(courseId, {
      status: 'error',
      generation_progress: null,
      last_error: message,
    });
    throw err;
  } finally {
    activeCourseGenerations.delete(courseId);
  }
}
