import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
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
import { ScheduleBanner } from './components/ScheduleBanner/ScheduleBanner';
import { TopBar } from './components/TopBar/TopBar';
import { useCourseWorkspace } from './hooks/useCourseWorkspace';
import type { HealthStatus, Lesson } from './types/course';

type WorkspaceTab = 'setup' | 'lessons' | 'history';
const TAB_ORDER: WorkspaceTab[] = ['setup', 'lessons', 'history'];

export function App() {
  const ws = useCourseWorkspace();
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('setup');
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isKeysOpen, setIsKeysOpen] = useState(false);
  const [previewLesson, setPreviewLesson] = useState<Lesson | null>(null);
  const tabRefs = useRef<Record<WorkspaceTab, HTMLButtonElement | null>>({
    setup: null,
    lessons: null,
    history: null,
  });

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

  function handleTabKeyDown(e: React.KeyboardEvent, idx: number) {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      activateTab(TAB_ORDER[(idx + 1) % TAB_ORDER.length], true);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      activateTab(
        TAB_ORDER[(idx - 1 + TAB_ORDER.length) % TAB_ORDER.length],
        true
      );
    } else if (e.key === 'Home') {
      e.preventDefault();
      activateTab(TAB_ORDER[0], true);
    } else if (e.key === 'End') {
      e.preventDefault();
      activateTab(TAB_ORDER[TAB_ORDER.length - 1], true);
    }
  }

  const deliveredCount = ws.lessons.filter(
    (l) => l.status === 'delivered'
  ).length;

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

              <div className="tabs-bar" role="tablist" aria-label="Course workspace">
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
                  onKeyDown={(e) => handleTabKeyDown(e, 0)}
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
                  onKeyDown={(e) => handleTabKeyDown(e, 1)}
                >
                  <ListChecks size={15} aria-hidden="true" />
                  <span>Lessons ({ws.lessons.length})</span>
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
                  onKeyDown={(e) => handleTabKeyDown(e, 2)}
                >
                  <History size={15} aria-hidden="true" />
                  <span>Delivery History ({ws.deliveryLogs.length})</span>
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
        lesson={previewLesson}
        onClose={() => setPreviewLesson(null)}
      />

      <AiChatWidget activeCourseId={ws.selectedCourseId} />
    </div>
  );
}

export default App;
