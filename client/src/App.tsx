import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileText,
  FileUp,
  History,
  Info,
  ListChecks,
  Menu,
  Plus,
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
import { useTheme } from './hooks/useTheme';
import type { HealthStatus, Lesson } from './types/course';
import {
  computeCourseReadingStats,
  formatHoursMinutes,
} from './utils/readingTime';

type WorkspaceTab = 'setup' | 'lessons' | 'hours' | 'history';

const WORKSPACE_TABS: WorkspaceTab[] = ['setup', 'lessons', 'hours', 'history'];

export function App() {
  const ws = useCourseWorkspace();
  const { theme, toggleTheme } = useTheme();
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('setup');
  const [isPdfOpen, setIsPdfOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isKeysOpen, setIsKeysOpen] = useState(false);
  const [previewLesson, setPreviewLesson] = useState<Lesson | null>(null);
  const tabRefs = useRef<Record<WorkspaceTab, HTMLButtonElement | null>>({
    setup: null,
    lessons: null,
    hours: null,
    history: null,
  });

  const hasPdfPreview = ws.selectedCourse?.source_type === 'pdf';

  useEffect(() => {
    setPreviewLesson(null);
    setIsPdfOpen(false);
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
    const idx = WORKSPACE_TABS.indexOf(currentTab);
    if (idx === -1) return;

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      activateTab(WORKSPACE_TABS[(idx + 1) % WORKSPACE_TABS.length], true);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      activateTab(
        WORKSPACE_TABS[(idx - 1 + WORKSPACE_TABS.length) % WORKSPACE_TABS.length],
        true
      );
    } else if (e.key === 'Home') {
      e.preventDefault();
      activateTab(WORKSPACE_TABS[0], true);
    } else if (e.key === 'End') {
      e.preventDefault();
      activateTab(WORKSPACE_TABS[WORKSPACE_TABS.length - 1], true);
    }
  }

  function openAndScrollPdfPreview() {
    if (!hasPdfPreview) return;
    setIsPdfOpen(true);
    requestAnimationFrame(() => {
      document
        .getElementById('pdf-preview-bar')
        ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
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
      <TopBar
        health={health}
        onOpenKeysModal={() => setIsKeysOpen(true)}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
      />

      {/* Tablet / mobile course switcher bar (<=1023px) */}
      <div className="mobile-course-bar" aria-label="Course switcher">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setMobileSidebarOpen(true)}
          aria-controls="course-sidebar"
          aria-expanded={mobileSidebarOpen}
          style={{ minWidth: 0, flex: 1, justifyContent: 'flex-start' }}
        >
          <Menu size={16} aria-hidden="true" />
          <span
            className="serif-title"
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {ws.selectedCourse
              ? ws.selectedCourse.name
              : `Courses (${ws.courses.length})`}
          </span>
        </button>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setIsUploadOpen(true)}
        >
          <Plus size={15} aria-hidden="true" />
          <span>Upload</span>
        </button>
      </div>

      <div className="workspace">
        <CourseSidebar
          courses={ws.courses}
          selectedCourseId={ws.selectedCourseId}
          isLoading={ws.isLoadingCourses}
          onSelectCourse={ws.selectCourse}
          onOpenUpload={() => setIsUploadOpen(true)}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />

        <main className="workspace-main">
          <div className="workspace-content">
            {ws.isLoadingCourses ? (
              <div className="panel-stack" aria-label="Loading workspace">
                <div className="card course-header-card" aria-hidden="true">
                  <div className="skeleton-block" style={{ height: '28px', width: '48%' }} />
                  <div className="skeleton-block" style={{ height: '18px', width: '72%' }} />
                  <div className="skeleton-block" style={{ height: '44px', width: '100%' }} />
                </div>
                <div className="panel" aria-hidden="true">
                  <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div className="skeleton-block" style={{ height: '22px', width: '36%' }} />
                    <div className="skeleton-block" style={{ height: '120px', width: '100%' }} />
                  </div>
                </div>
              </div>
            ) : !ws.selectedCourse ? (
              <div className="card empty-state">
                <div className="empty-state-icon" aria-hidden="true">
                  <BookOpen size={22} />
                </div>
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

                {/* Collapsible single-row PDF Preview bar */}
                {hasPdfPreview && (
                  <section
                    id="pdf-preview-bar"
                    className="pdf-bar-card"
                    aria-label="Original PDF Preview"
                  >
                    <button
                      type="button"
                      className="pdf-bar-trigger"
                      aria-expanded={isPdfOpen}
                      aria-controls="pdf-preview-body"
                      onClick={() => setIsPdfOpen((v) => !v)}
                    >
                      <div className="pdf-bar-left">
                        <span className="pdf-bar-icon" aria-hidden="true">
                          <FileText size={16} />
                        </span>
                        <span className="pdf-bar-title">PDF Preview</span>
                        <span className="tab-pill tabular">
                          {ws.selectedCourse.total_pages} pages
                        </span>
                        <span
                          className="pdf-bar-filename"
                          title={ws.selectedCourse.original_filename}
                        >
                          {ws.selectedCourse.original_filename}
                        </span>
                      </div>

                      <div className="pdf-bar-right">
                        {(ws.selectedCourse.pdf_reading_seconds || 0) > 0 && (
                          <span className="tab-pill mono">
                            {formatHoursMinutes(ws.selectedCourse.pdf_reading_seconds || 0)}
                          </span>
                        )}
                        <ChevronDown
                          size={18}
                          className={`pdf-bar-chevron ${
                            isPdfOpen ? 'pdf-bar-chevron--open' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                    </button>

                    {isPdfOpen && (
                      <div id="pdf-preview-body" className="pdf-bar-body">
                        <PdfPreviewPanel
                          course={ws.selectedCourse}
                          embedded={true}
                          onRecordPdfReading={ws.recordCoursePdfReading}
                          onFlushPdfReading={ws.flushCoursePdfReading}
                        />
                      </div>
                    )}
                  </section>
                )}

                {/* Underline Navigation Tabs */}
                <div
                  className="tabs-bar"
                  role="tablist"
                  aria-label="Course workspace"
                >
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
                    className={`tab-btn ${activeTab === 'setup' ? 'tab-btn--active' : ''}`}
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
                    className={`tab-btn ${activeTab === 'lessons' ? 'tab-btn--active' : ''}`}
                    onClick={() => activateTab('lessons')}
                    onKeyDown={(e) => handleTabKeyDown(e, 'lessons')}
                  >
                    <ListChecks size={15} aria-hidden="true" />
                    <span>Lessons</span>
                    <span className="tab-pill">{ws.lessons.length}</span>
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
                    className={`tab-btn ${activeTab === 'hours' ? 'tab-btn--active' : ''}`}
                    onClick={() => activateTab('hours')}
                    onKeyDown={(e) => handleTabKeyDown(e, 'hours')}
                  >
                    <Clock size={15} aria-hidden="true" />
                    <span>Reading Time</span>
                    {readingSummary.totalReadingSeconds > 0 && (
                      <span className="tab-pill mono">
                        {formatHoursMinutes(readingSummary.totalReadingSeconds)}
                      </span>
                    )}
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
                    className={`tab-btn ${activeTab === 'history' ? 'tab-btn--active' : ''}`}
                    onClick={() => activateTab('history')}
                    onKeyDown={(e) => handleTabKeyDown(e, 'history')}
                  >
                    <History size={15} aria-hidden="true" />
                    <span>Delivery History</span>
                    <span className="tab-pill">{ws.deliveryLogs.length}</span>
                  </button>
                </div>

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
                      onOpenPdfPreview={hasPdfPreview ? openAndScrollPdfPreview : undefined}
                      onGoToLessons={() => activateTab('lessons')}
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
          </div>
        </main>
      </div>

      {/* Floating Feedback Toast */}
      {ws.banner && (
        <div className="toast-region">
          <div
            className={`toast toast--${ws.banner.kind}`}
            role={ws.banner.kind === 'error' ? 'alert' : 'status'}
            aria-live={ws.banner.kind === 'error' ? 'assertive' : 'polite'}
          >
            <span className="toast-icon" aria-hidden="true">
              {ws.banner.kind === 'success' ? (
                <CheckCircle2 size={18} />
              ) : ws.banner.kind === 'error' ? (
                <AlertCircle size={18} />
              ) : (
                <Info size={18} />
              )}
            </span>
            <span className="toast-message">{ws.banner.message}</span>
            <button
              type="button"
              className="btn btn-link btn-xs btn-icon"
              aria-label="Dismiss notification"
              onClick={ws.clearBanner}
              style={{ color: 'var(--text-2)' }}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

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
