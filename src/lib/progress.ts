import { supabase, isSupabaseConfigured, getLocalUser } from './supabase';
import type { UserProgress, UserPreferences, Course, Lesson, Module } from '../types/catalog';

const STORAGE_KEYS = {
  PROGRESS: 'mindflix_progress',
  FAVORITES: 'mindflix_favorites',
  PREFERENCES: 'mindflix_preferences',
  RECENT_COURSES: 'mindflix_recent_courses',
  COURSE_SPEEDS: 'mindflix_course_speeds',
  PENDING_SYNC: 'mindflix_pending_sync',
  LAST_WATCHED: 'mindflix_last_watched'
};

export const DEFAULT_PREFERENCES: UserPreferences = {
  playback_speed: 1.0,
  autoplay_next: true,
  auto_preview: false,
  auto_resume: true,
  remember_speed_per_course: false,
  parallax_enabled: false,
  interactive_bg_enabled: false,
  reduce_motion: true,
  theme_id: 'cyan-indigo',
  background_style: 'aurora',
  gemini_api_key: '',
  selected_categories: [],
  first_login_notice_seen: false
};

// HELPER: GET NEXT LESSON OR RESUME LESSON FOR COURSE
export function getNextLessonToWatch(course: Course): { lesson?: Lesson; module?: Module; isResume: boolean; watchUrl: string; label: string } {
  const defaultLesson = course.modules?.[0]?.lessons?.[0];
  const defaultRes = {
    lesson: defaultLesson,
    module: course.modules?.[0],
    isResume: false,
    watchUrl: defaultLesson ? `/watch/${course.id}/${defaultLesson.id}` : '/courses',
    label: 'Assistir Agora'
  };

  if (!course || !course.modules || course.modules.length === 0) return defaultRes;
  
  const allProgress = getAllLocalProgress();
  
  // Flatten all lessons in order
  const flatLessons: { lesson: Lesson; module: Module }[] = [];
  for (const mod of course.modules) {
    for (const les of mod.lessons) {
      flatLessons.push({ lesson: les, module: mod });
    }
  }
  
  if (flatLessons.length === 0) return defaultRes;

  // Check if course has any progress (any lesson completed or position > 0)
  const hasStarted = flatLessons.some(item => {
    const prog = allProgress[item.lesson.id];
    return prog && (prog.completed || prog.percentage > 0 || prog.position_seconds > 0);
  });

  // Find the FIRST lesson in order that is NOT completed
  const firstUncompletedItem = flatLessons.find(item => {
    const prog = allProgress[item.lesson.id];
    return !prog || !prog.completed;
  });

  if (firstUncompletedItem) {
    return {
      lesson: firstUncompletedItem.lesson,
      module: firstUncompletedItem.module,
      isResume: hasStarted,
      watchUrl: `/watch/${course.id}/${firstUncompletedItem.lesson.id}`,
      label: hasStarted ? 'Continuar assistindo' : 'Assistir Agora'
    };
  }

  // If ALL lessons in the course are completed:
  const first = flatLessons[0];
  return {
    lesson: first.lesson,
    module: first.module,
    isResume: true,
    watchUrl: `/watch/${course.id}/${first.lesson.id}`,
    label: 'Reassistir Curso'
  };
}

// HELPER: GET NEXT LESSON OR RESUME LESSON FOR TRILHA
export function getNextLessonToWatchForTrilha(
  trilhaId: string, 
  allLessons: any[]
): { lesson?: any; courseId?: string; isResume: boolean; watchUrl: string; label: string } {
  const getItemId = (item: any) => item?.lesson?.id || item?.id;
  const defaultLessonItem = allLessons?.[0];
  const defaultLessonId = getItemId(defaultLessonItem);
  const defaultRes = {
    lesson: defaultLessonItem?.lesson || defaultLessonItem,
    courseId: defaultLessonItem?.courseId || defaultLessonItem?.course_id,
    isResume: false,
    watchUrl: defaultLessonId ? `/watch/trilha/${trilhaId}/${defaultLessonId}` : `/watch/trilha/${trilhaId}`,
    label: 'Iniciar Trilha'
  };

  if (!allLessons || allLessons.length === 0) return defaultRes;

  const allProgress = getAllLocalProgress();

  // Check if trilha has any progress
  const hasStarted = allLessons.some(item => {
    const lid = getItemId(item);
    const prog = lid ? allProgress[lid] : null;
    return prog && (prog.completed || prog.percentage > 0 || prog.position_seconds > 0);
  });

  // Find the FIRST lesson in chronological order that is NOT marked as completed
  const firstUncompletedItem = allLessons.find(item => {
    const lid = getItemId(item);
    const prog = lid ? allProgress[lid] : null;
    return !prog || !prog.completed;
  });

  if (firstUncompletedItem) {
    const uncompletedId = getItemId(firstUncompletedItem);
    return {
      lesson: firstUncompletedItem.lesson || firstUncompletedItem,
      courseId: firstUncompletedItem.courseId || firstUncompletedItem.course_id,
      isResume: hasStarted,
      watchUrl: uncompletedId ? `/watch/trilha/${trilhaId}/${uncompletedId}` : `/watch/trilha/${trilhaId}`,
      label: hasStarted ? 'Continuar assistindo' : 'Iniciar Trilha'
    };
  }

  // If ALL lessons in the trilha are completed:
  const first = allLessons[0];
  const firstId = getItemId(first);
  return {
    lesson: first.lesson || first,
    courseId: first.courseId || first.course_id,
    isResume: true,
    watchUrl: firstId ? `/watch/trilha/${trilhaId}/${firstId}` : `/watch/trilha/${trilhaId}`,
    label: 'Reassistir Trilha'
  };
}

// COURSE-SPECIFIC PLAYBACK SPEED
export function getCoursePlaybackSpeed(courseId: string): number {
  if (typeof window === 'undefined') return 1.0;
  const prefs = getUserPreferences();
  const defaultSpeed = typeof prefs.playback_speed === 'number'
    ? prefs.playback_speed
    : (parseFloat(prefs.playback_speed as any) || 1.0);

  if (!prefs.remember_speed_per_course) return defaultSpeed;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.COURSE_SPEEDS);
    const map = raw ? JSON.parse(raw) : {};
    const courseSpeed = map[courseId];
    if (courseSpeed) {
      const parsed = parseFloat(courseSpeed);
      if (!isNaN(parsed) && parsed > 0) return parsed;
    }
    return defaultSpeed;
  } catch {
    return defaultSpeed;
  }
}

export function saveCoursePlaybackSpeed(courseId: string, speed: number): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.COURSE_SPEEDS);
    const map = raw ? JSON.parse(raw) : {};
    map[courseId] = speed;
    localStorage.setItem(STORAGE_KEYS.COURSE_SPEEDS, JSON.stringify(map));
  } catch (err) {
    console.warn('Failed saving course speed', err);
  }
}

// PROGRESS MANAGEMENT WITH CONCURRENCY AND TIMESTAMP PROTECTION
export async function saveLessonProgress(
  courseId: string,
  lessonId: string,
  positionSeconds: number,
  durationSeconds: number,
  isManualComplete?: boolean
): Promise<UserProgress> {
  const percentage = durationSeconds > 0 
    ? Math.min(100, Math.round((positionSeconds / durationSeconds) * 100))
    : 0;
  
  // Rule: completed if >= 85% or manually completed
  const completed = isManualComplete || percentage >= 85;
  const now = new Date().toISOString();

  const progress: UserProgress = {
    course_id: courseId,
    lesson_id: lessonId,
    position_seconds: positionSeconds,
    duration_seconds: durationSeconds,
    percentage,
    completed,
    last_watched_at: now
  };

  if (typeof window !== 'undefined') {
    // Local cache with timestamp guard (prevent regression)
    const existing = getAllLocalProgress();
    const current = existing[lessonId];

    if (!current || !current.last_watched_at || new Date(now) >= new Date(current.last_watched_at)) {
      existing[lessonId] = progress;
      saveAllLocalProgress(existing);
    }

    if (durationSeconds > 0) {
      try {
        const raw = localStorage.getItem('mindflix_real_durations');
        const map = raw ? JSON.parse(raw) : {};
        const totalSecs = Math.round(durationSeconds);
        const mins = Math.floor(totalSecs / 60);
        const secs = totalSecs % 60;
        const hrs = Math.floor(mins / 60);
        const m = mins % 60;
        const durFormatted = hrs > 0 
          ? `${String(hrs).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
          : `${String(m).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
        
        map[lessonId] = {
          duration_seconds: totalSecs,
          duration_formatted: durFormatted
        };
        localStorage.setItem('mindflix_real_durations', JSON.stringify(map));
        window.dispatchEvent(new CustomEvent('mindflix-duration-updated', { 
          detail: { lessonId, duration_seconds: totalSecs, duration_formatted: durFormatted } 
        }));
      } catch (e) {}
    }

    // Update recent courses list
    trackRecentCourse(courseId);

    // Save to Supabase if available
    const user = getLocalUser();
    if (isSupabaseConfigured && supabase && user) {
      try {
        const { error } = await supabase.from('user_progress').upsert({
          user_id: user.id,
          course_id: courseId,
          lesson_id: lessonId,
          position_seconds: positionSeconds,
          duration_seconds: durationSeconds,
          percentage,
          completed,
          last_watched_at: now
        }, { onConflict: 'user_id,lesson_id' });

        if (error) throw error;
      } catch (err) {
        // Enqueue to pending sync
        enqueuePendingSync(progress);
      }
    }
  }

  return progress;
}

function enqueuePendingSync(progress: UserProgress): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PENDING_SYNC);
    const queue: Record<string, UserProgress> = raw ? JSON.parse(raw) : {};
    queue[progress.lesson_id] = progress;
    localStorage.setItem(STORAGE_KEYS.PENDING_SYNC, JSON.stringify(queue));
  } catch {}
}

export async function flushPendingSync(): Promise<void> {
  if (typeof window === 'undefined') return;
  const user = getLocalUser();
  if (!isSupabaseConfigured || !supabase || !user) return;

  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PENDING_SYNC);
    if (!raw) return;
    const queue: Record<string, UserProgress> = JSON.parse(raw);
    const items = Object.values(queue);
    if (items.length === 0) return;

    for (const item of items) {
      await supabase.from('user_progress').upsert({
        user_id: user.id,
        course_id: item.course_id,
        lesson_id: item.lesson_id,
        position_seconds: item.position_seconds,
        duration_seconds: item.duration_seconds,
        percentage: item.percentage,
        completed: item.completed,
        last_watched_at: item.last_watched_at
      }, { onConflict: 'user_id,lesson_id' });
    }

    localStorage.removeItem(STORAGE_KEYS.PENDING_SYNC);
  } catch (err) {
    console.warn('Could not flush pending sync queue:', err);
  }
}

export function getLessonProgress(lessonId: string): UserProgress | null {
  if (typeof window === 'undefined') return null;
  const all = getAllLocalProgress();
  return all[lessonId] || null;
}

function getUserScopedKey(baseKey: string): string {
  const user = getLocalUser();
  return user ? `${baseKey}_${user.id}` : baseKey;
}

export function getAllLocalProgress(): Record<string, UserProgress> {
  if (typeof window === 'undefined') return {};
  try {
    const key = getUserScopedKey(STORAGE_KEYS.PROGRESS);
    const userRaw = localStorage.getItem(key);
    const globalRaw = localStorage.getItem(STORAGE_KEYS.PROGRESS);
    const permanentRaw = localStorage.getItem('mindflix_progress_permanent');

    const userProg: Record<string, UserProgress> = userRaw ? JSON.parse(userRaw) : {};
    const globalProg: Record<string, UserProgress> = globalRaw ? JSON.parse(globalRaw) : {};
    const permanentProg: Record<string, UserProgress> = permanentRaw ? JSON.parse(permanentRaw) : {};

    // Merge: permanent + global + user scoped (preserving completed status regardless of logout)
    const merged: Record<string, UserProgress> = { ...permanentProg, ...globalProg, ...userProg };
    
    // Ensure any completed mark from any source is preserved
    for (const [id, item] of Object.entries(permanentProg)) {
      if (item?.completed && merged[id]) {
        merged[id].completed = true;
      }
    }
    for (const [id, item] of Object.entries(globalProg)) {
      if (item?.completed && merged[id]) {
        merged[id].completed = true;
      }
    }

    return merged;
  } catch {
    return {};
  }
}

export function saveAllLocalProgress(progressMap: Record<string, UserProgress>): void {
  if (typeof window === 'undefined') return;
  try {
    const key = getUserScopedKey(STORAGE_KEYS.PROGRESS);
    const json = JSON.stringify(progressMap);
    localStorage.setItem(key, json);
    localStorage.setItem(STORAGE_KEYS.PROGRESS, json);
    localStorage.setItem('mindflix_progress_permanent', json);
  } catch {}
}

export function getCourseCompletionStats(courseId: string, totalLessons: number): { completedCount: number; percentage: number } {
  if (typeof window === 'undefined' || totalLessons === 0) return { completedCount: 0, percentage: 0 };
  const all = getAllLocalProgress();
  const completedCount = Object.values(all).filter(p => p.course_id === courseId && p.completed).length;
  const percentage = Math.min(100, Math.round((completedCount / totalLessons) * 100));
  return { completedCount, percentage };
}

// RECENT COURSES TRACKING
export function trackRecentCourse(courseId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const key = getUserScopedKey(STORAGE_KEYS.RECENT_COURSES);
    const raw = localStorage.getItem(key) || localStorage.getItem(STORAGE_KEYS.RECENT_COURSES);
    let list: string[] = raw ? JSON.parse(raw) : [];
    list = [courseId, ...list.filter(id => id !== courseId)].slice(0, 10);
    localStorage.setItem(key, JSON.stringify(list));
    localStorage.setItem(STORAGE_KEYS.RECENT_COURSES, JSON.stringify(list));
  } catch (err) {
    console.warn(err);
  }
}

export function getRecentCourseIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const key = getUserScopedKey(STORAGE_KEYS.RECENT_COURSES);
    const raw = localStorage.getItem(key) || localStorage.getItem(STORAGE_KEYS.RECENT_COURSES);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

// FAVORITES / WATCHLIST
export function getFavoriteCourseIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const key = getUserScopedKey(STORAGE_KEYS.FAVORITES);
    const raw = localStorage.getItem(key) || localStorage.getItem(STORAGE_KEYS.FAVORITES);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function toggleFavorite(courseId: string): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const favorites = getFavoriteCourseIds();
  const isFav = favorites.includes(courseId);
  const updated = isFav ? favorites.filter(id => id !== courseId) : [...favorites, courseId];
  
  const key = getUserScopedKey(STORAGE_KEYS.FAVORITES);
  localStorage.setItem(key, JSON.stringify(updated));
  localStorage.setItem(STORAGE_KEYS.FAVORITES, JSON.stringify(updated));

  const user = getLocalUser();
  if (isSupabaseConfigured && supabase && user) {
    try {
      if (isFav) {
        await supabase.from('favorites').delete().match({ user_id: user.id, course_id: courseId });
      } else {
        await supabase.from('favorites').insert({ user_id: user.id, course_id: courseId });
      }
    } catch (err) {
      console.warn('Could not sync favorite to Supabase:', err);
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('mindflix:favorites-changed', {
      detail: { id: courseId, isFav: !isFav }
    }));
  }

  return !isFav;
}

export function isCourseFavorite(courseId: string): boolean {
  if (typeof window === 'undefined') return false;
  return getFavoriteCourseIds().includes(courseId);
}

export const isFavorite = isCourseFavorite;
export const isTrilhaFavorite = isCourseFavorite;
export const toggleTrilhaFavorite = toggleFavorite;

function getPrefStorageKey(): string {
  return getUserScopedKey(STORAGE_KEYS.PREFERENCES);
}

function checkParallaxDefaultMigration(): void {
  if (typeof window === 'undefined') return;
  try {
    const MIGRATION_KEY = 'mindflix_parallax_disabled_v1';
    if (!localStorage.getItem(MIGRATION_KEY)) {
      const keys = [
        STORAGE_KEYS.PREFERENCES,
        `${STORAGE_KEYS.PREFERENCES}_user-lemmg0800`,
        `${STORAGE_KEYS.PREFERENCES}_user-tamydoagro`
      ];
      for (const k of keys) {
        const raw = localStorage.getItem(k);
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            parsed.parallax_enabled = false;
            localStorage.setItem(k, JSON.stringify(parsed));
          } catch {}
        }
      }
      localStorage.setItem(MIGRATION_KEY, 'true');
    }
  } catch {}
}

// PREFERENCES
export function getUserPreferences(): UserPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  try {
    checkParallaxDefaultMigration();
    const key = getPrefStorageKey();
    const raw = localStorage.getItem(key) || localStorage.getItem(STORAGE_KEYS.PREFERENCES);
    return raw ? { ...DEFAULT_PREFERENCES, ...JSON.parse(raw) } : DEFAULT_PREFERENCES;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export async function saveUserPreferences(prefs: Partial<UserPreferences>): Promise<UserPreferences> {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  const current = getUserPreferences();
  const updated = { ...current, ...prefs };
  const key = getPrefStorageKey();
  localStorage.setItem(key, JSON.stringify(updated));
  localStorage.setItem(STORAGE_KEYS.PREFERENCES, JSON.stringify(updated));

  const user = getLocalUser();
  if (isSupabaseConfigured && supabase && user) {
    try {
      await supabase.from('user_preferences').upsert({
        user_id: user.id,
        ...updated,
        updated_at: new Date().toISOString()
      });
    } catch (err) {
      console.warn('Could not sync preferences to Supabase:', err);
    }
  }

  return updated;
}

export async function syncPreferencesFromSupabase(): Promise<void> {
  if (typeof window === 'undefined') return;
  const user = getLocalUser();
  if (!isSupabaseConfigured || !supabase || !user) return;

  try {
    const { data, error } = await supabase
      .from('user_preferences')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();

    if (data && !error) {
      const { user_id, created_at, updated_at, ...remotePrefs } = data;
      const key = getPrefStorageKey();
      const current = getUserPreferences();
      const merged = { ...current, ...remotePrefs };
      localStorage.setItem(key, JSON.stringify(merged));
      localStorage.setItem(STORAGE_KEYS.PREFERENCES, JSON.stringify(merged));
    }
  } catch (err) {
    console.warn('Failed syncing remote preferences:', err);
  }
}

// SYNC ALL DATA FROM SUPABASE WITH CONFLICT RESOLUTION
export async function syncProgressFromSupabase(): Promise<void> {
  if (typeof window === 'undefined') return;
  const user = getLocalUser();
  if (!isSupabaseConfigured || !supabase || !user) return;

  try {
    // Sync preferences first
    await syncPreferencesFromSupabase();

    // Flush any offline changes first
    await flushPendingSync();

    const { data, error } = await supabase
      .from('user_progress')
      .select('*')
      .eq('user_id', user.id);

    if (error || !data) return;

    const localProgress = getAllLocalProgress();
    let updatedAny = false;

    for (const remote of data) {
      const local = localProgress[remote.lesson_id];
      // Remote only wins if local is missing, has no timestamp, or remote timestamp is strictly newer
      if (!local || !local.last_watched_at || new Date(remote.last_watched_at) > new Date(local.last_watched_at)) {
        localProgress[remote.lesson_id] = {
          course_id: remote.course_id,
          lesson_id: remote.lesson_id,
          position_seconds: Number(remote.position_seconds),
          duration_seconds: Number(remote.duration_seconds),
          percentage: Number(remote.percentage),
          completed: Boolean(remote.completed),
          last_watched_at: remote.last_watched_at
        };
        updatedAny = true;
      }
    }

    if (updatedAny) {
      localStorage.setItem(STORAGE_KEYS.PROGRESS, JSON.stringify(localProgress));
    }
  } catch (err) {
    console.warn('Failed syncing remote progress, preserving local:', err);
  }
}

// CONVENIENCE HELPERS FOR SIDEBARS & TRILHAS
export function isLessonCompleted(lessonId: string): boolean {
  if (typeof window === 'undefined') return false;
  const all = getAllLocalProgress();
  return Boolean(all[lessonId]?.completed);
}

export async function toggleLessonCompleted(lessonId: string, courseId?: string): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const all = getAllLocalProgress();
  const current = all[lessonId];
  const newCompleted = !current?.completed;
  const cId = courseId || current?.course_id || 'unknown';

  await saveLessonProgress(cId, lessonId, newCompleted ? 100 : 0, 100, newCompleted);

  // Dispatch global event for reactive UI update
  window.dispatchEvent(new CustomEvent('mindflix:progress-updated', {
    detail: { lessonId, courseId: cId, completed: newCompleted }
  }));

  return newCompleted;
}

export function getUserProgress(): { completed_lessons: Record<string, boolean>; lesson_positions: Record<string, number> } {
  if (typeof window === 'undefined') return { completed_lessons: {}, lesson_positions: {} };
  const all = getAllLocalProgress();
  const completed_lessons: Record<string, boolean> = {};
  const lesson_positions: Record<string, number> = {};

  for (const [id, item] of Object.entries(all)) {
    if (item.completed) {
      completed_lessons[id] = true;
    }
    if (item.position_seconds > 0) {
      lesson_positions[id] = item.position_seconds;
    }
  }

  return { completed_lessons, lesson_positions };
}

export function getRealDurationForLesson(lessonId: string): { duration_seconds: number; duration_formatted: string } | null {
  if (typeof window === 'undefined' || !lessonId) return null;
  try {
    const raw = localStorage.getItem('mindflix_real_durations');
    if (!raw) return null;
    const map = JSON.parse(raw);
    return map[lessonId] || null;
  } catch (e) {
    return null;
  }
}



// LAST WATCHED LESSON TRACKING
export interface LastWatchedLesson {
  courseId: string;
  courseTitle: string;
  lessonId: string;
  lessonTitle: string;
  moduleTitle?: string;
  thumbnail?: string;
  watchUrl: string;
  trilhaId?: string;
  trilhaTitle?: string;
  position_seconds?: number;
  duration_seconds?: number;
  percentage?: number;
  completed?: boolean;
  source?: string;
  updated_at: string;
}

export function getLastWatchedLesson(): LastWatchedLesson | null {
  if (typeof window === 'undefined') return null;
  try {
    const key = getUserScopedKey(STORAGE_KEYS.LAST_WATCHED);
    const raw = localStorage.getItem(key) || localStorage.getItem(STORAGE_KEYS.LAST_WATCHED);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function saveLastWatchedLesson(item: Partial<LastWatchedLesson> & { courseId: string; lessonId: string }): LastWatchedLesson | null {
  if (typeof window === 'undefined') return null;
  try {
    const existing = getLastWatchedLesson();
    const updated: LastWatchedLesson = {
      courseId: item.courseId,
      courseTitle: item.courseTitle || (existing?.courseId === item.courseId ? existing.courseTitle : 'Curso'),
      lessonId: item.lessonId,
      lessonTitle: item.lessonTitle || (existing?.lessonId === item.lessonId ? existing.lessonTitle : 'Aula'),
      moduleTitle: item.moduleTitle !== undefined ? item.moduleTitle : (existing?.lessonId === item.lessonId ? existing.moduleTitle : undefined),
      thumbnail: item.thumbnail || existing?.thumbnail || '',
      watchUrl: item.watchUrl || existing?.watchUrl || (item.trilhaId ? `/watch/trilha/${item.trilhaId}/${item.lessonId}` : `/watch/${item.courseId}/${item.lessonId}`),
      trilhaId: item.trilhaId !== undefined ? item.trilhaId : existing?.trilhaId,
      trilhaTitle: item.trilhaTitle !== undefined ? item.trilhaTitle : existing?.trilhaTitle,
      position_seconds: typeof item.position_seconds === 'number' ? item.position_seconds : (existing?.lessonId === item.lessonId ? (existing.position_seconds || 0) : 0),
      duration_seconds: typeof item.duration_seconds === 'number' ? item.duration_seconds : (existing?.lessonId === item.lessonId ? (existing.duration_seconds || 0) : 0),
      percentage: typeof item.percentage === 'number' ? item.percentage : (existing?.lessonId === item.lessonId ? (existing.percentage || 0) : 0),
      completed: typeof item.completed === 'boolean' ? item.completed : (existing?.lessonId === item.lessonId ? (existing.completed || false) : false),
      source: item.source || existing?.source || '',
      updated_at: new Date().toISOString()
    };

    const key = getUserScopedKey(STORAGE_KEYS.LAST_WATCHED);
    localStorage.setItem(key, JSON.stringify(updated));
    localStorage.setItem(STORAGE_KEYS.LAST_WATCHED, JSON.stringify(updated));

    trackRecentCourse(item.courseId);

    window.dispatchEvent(new CustomEvent('mindflix:last-watched-updated', {
      detail: updated
    }));

    return updated;
  } catch (err) {
    console.warn('Erro ao salvar última aula assistida:', err);
    return null;
  }
}

export function clearLastWatchedLesson(): void {
  if (typeof window === 'undefined') return;
  try {
    const key = getUserScopedKey(STORAGE_KEYS.LAST_WATCHED);
    localStorage.removeItem(key);
    localStorage.removeItem(STORAGE_KEYS.LAST_WATCHED);
    window.dispatchEvent(new CustomEvent('mindflix:last-watched-updated', { detail: null }));
  } catch {}
}