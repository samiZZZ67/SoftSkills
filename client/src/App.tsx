import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Clock,
  FileText,
  FileUp,
  History,
  ListChecks,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { api } from './api/client';
import { AiChatWidget } from './components/AiChatWidget/AiChatWidget';
import { CourseSetup } from './components/CourseSetup/CourseSetup';
import { CourseSidebar } from './components/CourseSidebar/CourseSidebar';
import { CourseUploadModal } from './components/CourseUploadModal/CourseUploadModal';
import { DeliveryHistory } from './components/DeliveryHistory/DeliveryHistory';
import { GeminiKeysModal } from './components/GeminiKeysModal/GeminiKeysModal';
import { LessonPreviewModal } from './components/LessonPreviewModal/LessonPreviewModal';
import { LessonWorkspace } from './components/LessonWorkspace/LessonWorkspace';
import { PdfPreviewPanel } from './components/PdfPreviewPanel/PdfPreviewPanel';
import { ReadingTimePanel } from './components/ReadingTimePanel/ReadingTimePanel';
import { ScheduleBanner } from './components/ScheduleBanner/ScheduleBanner';
import { TopBar } from './components/TopBar/TopBar';
import { useCourseWorkspace } from './hooks/useCourseWorkspace';
import type { HealthStatus, Lesson } from './types/course';
import {
  computeCourseReadingStats,
  formatHoursMinutes,
} from './utils/readingTime';

type WorkspaceTab = 'pdf' | 'setup' | 'lessons' | 'hours' | 'history';

export function App() {
  const ws = useCourseWorkspace();
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('setup');
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isKeysOpen, setIsKeysOpen] = useState(false);
  const [previewLesson, setPreviewLesson] = useState<Lesson | null>(null);
  const tabRefs = useRef<Record<WorkspaceTab, HTMLButtonElement | null>>({
    pdf: null,
    setup: null,
    lessons: null,
    hours: null,
    history: null,
  });

  const hasPdfPreview = ws.selectedCourse?.source_type === 'pdf';
  const visibleTabs: WorkspaceTab[] = hasPdfPreview
    ? ['pdf', 'setup', 'lessons', 'hours', 'history']
    : ['setup', 'lessons', 'hours', 'history'];

  useEffect(() => {
    if (!hasPdfPreview && activeTab === 'pdf') {
      setActiveTab('setup');
    }
  }, [hasPdfPreview, activeTab]);

  useEffect(() => {
    setPreviewLesson(null);
  }, [ws.selectedCourseId]);

  const refreshHealth = useCallback(() => {
    void api
      .getHealth()
      .then((res) => setHealth(res))
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshHealth();
  }, [refreshHealth]);

  function activateTab(tab: WorkspaceTab, moveFocus: boolean = false) {
    setActiveTab(tab);
    if (moveFocus) {
      requestAnimationFrame(() => tabRefs.current[tab]?.focus());
    }
  }

  function handleTabKeyDown(e: React.KeyboardEvent, currentTab: WorkspaceTab) {
    const idx = visibleTabs.indexOf(currentTab);
    if (idx === -1) return;

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      activateTab(visibleTabs[(idx + 1) % visibleTabs.length], true);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      activateTab(
        visibleTabs[(idx - 1 + visibleTabs.length) % visibleTabs.length],
        true
      );
    } else if (e.key === 'Home') {
      e.preventDefault();
      activateTab(visibleTabs[0], true);
    } else if (e.key === 'End') {
      e.preventDefault();
      activateTab(visibleTabs[visibleTabs.length - 1], true);
    }
  }

  const deliveredCount = ws.lessons.filter(
    (l) => l.status === 'delivered'
  ).length;
  const readingSummary = computeCourseReadingStats(
    ws.lessons,
    ws.selectedCourse
  );
  const activePreviewLesson = previewLesson
    ? ws.lessons.find((l) => l.id === previewLesson.id) ?? previewLesson
    : null;

  return (
    <div className="app-shell">
      <TopBar health={health} onOpenKeysModal={() => setIsKeysOpen(true)} />

      <div className="workspace-layout">
        <CourseSidebar
          courses={ws.courses}
          selectedCourseId={ws.selectedCourseId}
          isLoading={ws.isLoadingCourses}
          onSelectCourse={ws.selectCourse}
          onOpenUpload={() => setIsUploadOpen(true)}
        />

        <main className="main-pane">
          {ws.banner && (
            <div className={`alert alert--${ws.banner.kind}`} role="status">
              <span>{ws.banner.message}</span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label="Dismiss notification"
                onClick={ws.clearBanner}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          )}

          {ws.isLoadingCourses ? (
            <div className="panel">
              <div
                className="panel-body"
                style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}
              >
                <div className="skeleton" style={{ height: '28px', width: '40%' }} />
                <div className="skeleton" style={{ height: '120px' }} />
              </div>
            </div>
          ) : !ws.selectedCourse ? (
            <div className="empty-state">
              <BookOpen
                size={28}
                aria-hidden="true"
                style={{ color: 'var(--accent-primary)' }}
              />
              <h2 className="empty-state-title">
                Convert a course outline into daily Telegram lessons
              </h2>
              <p className="empty-state-desc">
                Upload a PDF or Markdown outline, map topics to Telegram forum
                topic IDs, and schedule automated daily delivery.
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setIsUploadOpen(true)}
              >
                <FileUp size={16} aria-hidden="true" />
                <span>Upload Course Outline</span>
              </button>
            </div>
          ) : (
            <>
              <ScheduleBanner
                course={ws.selectedCourse}
                lessonCount={ws.lessons.length}
                deliveredCount={deliveredCount}
                pendingAction={ws.pendingAction}
                onStart={async (sendNow, rebuild) => {
                  const ok = await ws.startCourse(sendNow, rebuild);
                  if (ok) setActiveTab('lessons');
                }}
                onPause={ws.pauseCourse}
                onResume={ws.resumeCourse}
                onSendDueDayNow={ws.sendDueDayNow}
                onOverrideSchedule={ws.overrideCourseSchedule}
                onCountdownDue={() => {
                  if (ws.selectedCourse) {
                    void ws.refreshCourseDetail(ws.selectedCourse.id).catch(() => {});
                  }
                }}
                onDeleteCourse={ws.deleteSelectedCourse}
              />

              <div
                className="workspace-tabs-shell"
                role="tablist"
                aria-label="Course workspace"
              >
                {hasPdfPreview && (
                  <div className="pdf-preview-tab-row" role="presentation">
                    <button
                      ref={(el) => {
                        tabRefs.current.pdf = el;
                      }}
                      type="button"
                      role="tab"
                      id="tab-pdf"
                      tabIndex={activeTab === 'pdf' ? 0 : -1}
                      aria-selected={activeTab === 'pdf'}
                      aria-controls="panel-pdf"
                      className="tab-btn tab-btn--pdf"
                      onClick={() => activateTab('pdf')}
                      onKeyDown={(e) => handleTabKeyDown(e, 'pdf')}
                    >
                      <FileText size={15} aria-hidden="true" />
                      <span>PDF Preview</span>
                      <span className="tab-meta-pill mono">
                        {ws.selectedCourse.total_pages}p
                      </span>
                    </button>
                    <span
                      className="pdf-preview-tab-meta mono"
                      title={ws.selectedCourse.original_filename}
                    >
                      {ws.selectedCourse.original_filename}
                    </span>
                  </div>
                )}

                <div className="tabs-bar" role="presentation">
                  <button
                    ref={(el) => {
                      tabRefs.current.setup = el;
                    }}
                    type="button"
                    role="tab"
                    id="tab-setup"
                    tabIndex={activeTab === 'setup' ? 0 : -1}
                    aria-selected={activeTab === 'setup'}
                    aria-controls="panel-setup"
                    className="tab-btn"
                    onClick={() => activateTab('setup')}
                    onKeyDown={(e) => handleTabKeyDown(e, 'setup')}
                  >
                    <SlidersHorizontal size={15} aria-hidden="true" />
                    <span>Configuration</span>
                  </button>

                  <button
                    ref={(el) => {
                      tabRefs.current.lessons = el;
                    }}
                    type="button"
                    role="tab"
                    id="tab-lessons"
                    tabIndex={activeTab === 'lessons' ? 0 : -1}
                    aria-selected={activeTab === 'lessons'}
                    aria-controls="panel-lessons"
                    className="tab-btn"
                    onClick={() => activateTab('lessons')}
                    onKeyDown={(e) => handleTabKeyDown(e, 'lessons')}
                  >
                    <ListChecks size={15} aria-hidden="true" />
                    <span>Lessons ({ws.lessons.length})</span>
                  </button>

                  <button
                    ref={(el) => {
                      tabRefs.current.hours = el;
                    }}
                    type="button"
                    role="tab"
                    id="tab-hours"
                    tabIndex={activeTab === 'hours' ? 0 : -1}
                    aria-selected={activeTab === 'hours'}
                    aria-controls="panel-hours"
                    className="tab-btn"
                    onClick={() => activateTab('hours')}
                    onKeyDown={(e) => handleTabKeyDown(e, 'hours')}
                  >
                    <Clock size={15} aria-hidden="true" />
                    <span>
                      Reading Time (
                      {formatHoursMinutes(readingSummary.totalReadingSeconds)})
                    </span>
                  </button>

                  <button
                    ref={(el) => {
                      tabRefs.current.history = el;
                    }}
                    type="button"
                    role="tab"
                    id="tab-history"
                    tabIndex={activeTab === 'history' ? 0 : -1}
                    aria-selected={activeTab === 'history'}
                    aria-controls="panel-history"
                    className="tab-btn"
                    onClick={() => activateTab('history')}
                    onKeyDown={(e) => handleTabKeyDown(e, 'history')}
                  >
                    <History size={15} aria-hidden="true" />
                    <span>Delivery History ({ws.deliveryLogs.length})</span>
                  </button>
                </div>
              </div>

              {activeTab === 'pdf' && hasPdfPreview && (
                <div role="tabpanel" id="panel-pdf" aria-labelledby="tab-pdf">
                  <PdfPreviewPanel
                    course={ws.selectedCourse}
                    onRecordPdfReading={ws.recordCoursePdfReading}
                    onFlushPdfReading={ws.flushCoursePdfReading}
                  />
                </div>
              )}

              {activeTab === 'setup' && (
                <div role="tabpanel" id="panel-setup" aria-labelledby="tab-setup">
                  <CourseSetup
                    course={ws.selectedCourse}
                    onCourseUpdated={ws.updateSelectedCourse}
                    onNotify={ws.notify}
                  />
                </div>
              )}

              {activeTab === 'lessons' && (
                <div role="tabpanel" id="panel-lessons" aria-labelledby="tab-lessons">
                  <LessonWorkspace
                    lessons={ws.lessons}
                    deliveryLogs={ws.deliveryLogs}
                    busyLesson={ws.busyLesson}
                    isCourseGenerating={ws.selectedCourse.status === 'generating'}
                    onPreview={setPreviewLesson}
                    onRegenerate={ws.regenerateLesson}
                    onSendNow={ws.sendLessonNow}
                    onResend={ws.resendLesson}
                  />
                </div>
              )}

              {activeTab === 'hours' && (
                <div role="tabpanel" id="panel-hours" aria-labelledby="tab-hours">
                  <ReadingTimePanel
                    course={ws.selectedCourse}
                    lessons={ws.lessons}
                    onPreviewLesson={setPreviewLesson}
                    onOpenPdfPreview={hasPdfPreview ? () => activateTab('pdf') : undefined}
                  />
                </div>
              )}

              {activeTab === 'history' && (
                <div role="tabpanel" id="panel-history" aria-labelledby="tab-history">
                  <DeliveryHistory logs={ws.deliveryLogs} />
                </div>
              )}
            </>
          )}
        </main>
      </div>

      <CourseUploadModal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        onUploaded={(course) => {
          setIsUploadOpen(false);
          ws.registerUploadedCourse(course);
          setActiveTab('setup');
        }}
      />

      <GeminiKeysModal
        isOpen={isKeysOpen}
        onClose={() => setIsKeysOpen(false)}
        onKeysChanged={refreshHealth}
      />

      <LessonPreviewModal
        lesson={activePreviewLesson}
        lessons={ws.lessons}
        onSelectLesson={setPreviewLesson}
        onRecordReading={ws.recordLessonReading}
        onFlushReading={ws.flushLessonReading}
        onClose={() => setPreviewLesson(null)}
      />

      <AiChatWidget
        activeCourseId={ws.selectedCourseId}
        health={health}
        onSettingsChanged={refreshHealth}
      />
    </div>
  );
}

export default App;
