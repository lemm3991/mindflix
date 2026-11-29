import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const mindflixRoot = 'D:\\Projetos Antigravity\\MindFlix';
const catalogPath = path.join(mindflixRoot, 'src', 'data', 'catalog.json');
const durationsPath = path.join(mindflixRoot, 'src', 'data', 'video_durations.json');
const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
const durations = JSON.parse(fs.readFileSync(durationsPath, 'utf8'));

const coursesRoot = 'D:\\Projetos Antigravity\\Cursos Mindflix';
const yogueDir = path.join(coursesRoot, 'outros', 'Imersao Yogue-se');

function getDuration(fullPath) {
  try {
    const out = JSON.parse(execSync(`ffprobe -v error -show_entries format=duration -of json "${fullPath}"`).toString());
    return Math.round(parseFloat(out.format.duration || 0));
  } catch (e) {
    return 0;
  }
}

function formatDuration(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${h}h ${m.toString().padStart(2, '0')}m`;
}

console.log('--- Processando Imersão Yogue-se +Vitalidade (Prem Ras Kaur) ---');

const files = fs.readdirSync(yogueDir);
const vidFiles = files.filter(f => /\.(mp4|mkv|webm)$/i.test(f));
const docFiles = files.filter(f => /\.(pdf|txt|docx)$/i.test(f));

vidFiles.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));

let totalSec = 0;
const lessons = [];

vidFiles.forEach((file, idx) => {
  const full = path.join(yogueDir, file);
  const dur = getDuration(full);
  totalSec += dur;
  const rel = 'outros/Imersao Yogue-se/' + file;

  let lessonTitle = file.replace(/\.mp4$/i, '');
  if (file.includes('02 - AULA 1')) lessonTitle = '01 - AULA 1: Despertar da Vitalidade';
  else if (file.includes('03 - AULA 2')) lessonTitle = '02 - AULA 2: Expansão Pulmonar e Prana';
  else if (file.includes('04 - AULA 3')) lessonTitle = '03 - AULA 3: Fortalecimento do Campo Eletromagnético';
  else if (file.includes('05 - AULA 4')) lessonTitle = '04 - AULA 4: Vencendo Limites e Resistência';
  else if (file.includes('06 - DIA 5') || file.includes('AULA 5')) lessonTitle = '05 - DIA 5: Chega de Sobreviver';

  const lessonId = 'course-imersao-yogue-se-mod-01-les-' + (idx + 1).toString().padStart(2, '0');

  durations[lessonId] = dur;
  durations[rel] = dur;
  durations[file] = dur;

  lessons.push({
    id: lessonId,
    lesson_id: lessonId,
    title: lessonTitle,
    display_title: lessonTitle,
    order: idx + 1,
    duration_seconds: dur,
    duration_formatted: formatDuration(dur),
    video_path: rel,
    relative_path: rel,
    materials: idx === 0 ? docFiles.map(df => ({
      id: 'mat-' + df.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      title: df.replace(/\.[^/.]+$/, ''),
      type: path.extname(df).slice(1).toLowerCase(),
      relative_path: 'outros/Imersao Yogue-se/' + df
    })) : []
  });
});

const course = {
  id: 'course-imersao-yogue-se',
  slug: 'imersao-yogue-se',
  raw_title: 'Imersao Yogue-se',
  display_title: 'Imersão Yogue-se +Vitalidade — Prem Ras Kaur',
  detected_title: 'Imersão Yogue-se +Vitalidade',
  description: 'Imersão prática completa de Kundalini Yoga com Prem Ras Kaur. Práticas voltadas para o despertar da vitalidade, fortalecimento do sistema nervoso e imunológico, expansão respiratória e clareza mental.',
  provider: 'Prem Ras Kaur',
  categories: ['saude-bem-estar', 'desenvolvimento-pessoal'],
  detected_categories: ['saude-bem-estar'],
  tags: ['Kundalini Yoga', 'Yoga', 'Prem Ras Kaur', 'Vitalidade', 'Respiração', 'Meditação', 'Saúde e Bem-Estar'],
  detected_tags: ['Yoga', 'Vitalidade', 'Prem Ras Kaur'],
  relative_path: 'outros/Imersao Yogue-se',
  modules_count: 1,
  lessons_count: lessons.length,
  total_duration_seconds: totalSec,
  total_duration_formatted: formatDuration(totalSec),
  cover_image: '/covers/cover-imersao-yogue-se.jpg',
  is_featured: true,
  is_project: false,
  is_comece_por_aqui: false,
  is_hidden: false,
  classification_source: 'manual',
  source: 'outros',
  modules: [
    {
      id: 'course-imersao-yogue-se-mod-01',
      module_id: 'course-imersao-yogue-se-mod-01',
      title: 'Módulo 01 - Gravações da Imersão Vitalidade',
      display_title: 'Módulo 01 - Gravações da Imersão Vitalidade',
      order: 1,
      lessons_count: lessons.length,
      duration_seconds: totalSec,
      duration_formatted: formatDuration(totalSec),
      lessons: lessons
    }
  ]
};

console.log('Imersão Yogue-se pronta:', course.lessons_count, 'aulas, duração:', course.total_duration_formatted);

catalog.courses = catalog.courses.filter(c => c.id !== course.id && c.slug !== course.slug);
catalog.courses.push(course);

fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2), 'utf8');
fs.writeFileSync(durationsPath, JSON.stringify(durations, null, 2), 'utf8');

console.log('Atualizado catalog.json: Total de cursos =', catalog.courses.length);
console.log('Atualizado video_durations.json: Total de chaves =', Object.keys(durations).length);
