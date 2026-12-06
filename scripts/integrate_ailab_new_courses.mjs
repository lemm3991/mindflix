import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const catalogPath = path.resolve('src/data/catalog.json');
const durationsPath = path.resolve('src/data/video_durations.json');
const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
const durations = JSON.parse(fs.readFileSync(durationsPath, 'utf8'));

const coursesRoot = 'D:\\Projetos Antigravity\\Cursos Mindflix';
const videoExts = new Set(['.mp4', '.mkv', '.webm', '.avi', '.mov', '.m4v']);
const materialExts = new Set(['.pdf', '.docx', '.doc', '.ppt', '.pptx', '.xlsx', '.txt', '.md', '.zip', '.rar', '.skill', '.json']);

function getDuration(fullPath) {
  try {
    const out = JSON.parse(execSync(`ffprobe -v error -show_entries format=duration -of json "${fullPath}"`).toString());
    return Math.round(parseFloat(out.format?.duration || 0));
  } catch (e) {
    console.warn('ffprobe failed for:', fullPath);
    return 0;
  }
}

function formatDuration(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${h}h ${m.toString().padStart(2, '0')}m`;
}

function slugify(text) {
  return text
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function generateCover(videoPath, outCoverName) {
  const outCover = path.resolve('public/covers', outCoverName);
  if (!fs.existsSync(path.dirname(outCover))) {
    fs.mkdirSync(path.dirname(outCover), { recursive: true });
  }
  try {
    execSync(`ffmpeg -y -ss 00:00:15 -i "${videoPath}" -vframes 1 -q:v 2 "${outCover}"`, { stdio: 'pipe' });
    console.log(`Cover generated: /covers/${outCoverName} (${fs.statSync(outCover).size} bytes)`);
    return `/covers/${outCoverName}`;
  } catch (e) {
    console.warn('Cover generation failed for:', outCoverName, e.message);
    return '';
  }
}

// =========================================================================
// 1. IA-LAND (AI LAB/IA-LAND)
// =========================================================================
console.log('\n--- Processing IA-LAND ---');
const ialandRoot = path.join(coursesRoot, 'AI LAB', 'IA-LAND');
const ialandModDirs = fs.readdirSync(ialandRoot, { withFileTypes: true })
  .filter(d => d.isDirectory() && !['scripts', '_transcode_tmp'].includes(d.name))
  .map(d => d.name)
  .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

const ialandRootMaterials = fs.readdirSync(ialandRoot, { withFileTypes: true })
  .filter(f => f.isFile() && materialExts.has(path.extname(f.name).toLowerCase()))
  .map(f => ({
    id: 'mat-' + slugify(f.name),
    title: f.name.replace(/\.[^/.]+$/, ''),
    type: path.extname(f.name).slice(1).toLowerCase(),
    relative_path: `AI LAB/IA-LAND/${f.name}`
  }));

let ialandTotalSec = 0;
let ialandTotalLessons = 0;
let ialandFirstVideo = '';
const ialandModules = [];

const ialandModTitles = {
  '01 - BOAS VINDAS (nao pule)': 'Módulo 01 - Boas-Vindas e Visão Geral',
  '02 - A ENGENHARIA REVERSA DA CONVERSAO': 'Módulo 02 - A Engenharia Reversa da Conversão',
  '03 - Blueprint LAND-IA': 'Módulo 03 - Blueprint LAND-IA',
  '04 - Direcao Visual LAND-IA': 'Módulo 04 - Direção Visual LAND-IA',
  '05 - Construcao Guiada por Secoes': 'Módulo 05 - Construção Guiada por Seções'
};

ialandModDirs.forEach((modDirName, mIdx) => {
  const fullModDir = path.join(ialandRoot, modDirName);
  const files = fs.readdirSync(fullModDir, { withFileTypes: true }).filter(f => f.isFile()).map(f => f.name);
  const vidFiles = files.filter(f => videoExts.has(path.extname(f).toLowerCase()))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const docFiles = files.filter(f => materialExts.has(path.extname(f).toLowerCase()));

  let modSec = 0;
  const modLessons = [];

  vidFiles.forEach((vFile, lIdx) => {
    const fullVid = path.join(fullModDir, vFile);
    if (!ialandFirstVideo) ialandFirstVideo = fullVid;
    const dur = getDuration(fullVid);
    modSec += dur;
    ialandTotalSec += dur;
    ialandTotalLessons++;

    const relVid = `AI LAB/IA-LAND/${modDirName}/${vFile}`;
    const lessonTitle = vFile.replace(/\.[^/.]+$/, '');
    const lessonId = `course-ia-land-mod-${String(mIdx + 1).padStart(2, '0')}-les-${String(lIdx + 1).padStart(2, '0')}`;

    durations[lessonId] = dur;
    durations[relVid] = dur;
    durations[vFile] = dur;

    // Match lesson number like 2.4 or 3.1 or attach module-level docs to lesson 1
    const modNum = mIdx + 1;
    const lesNum = lIdx + 1;
    const tagPattern1 = `${modNum}.${lesNum}`;
    const matchingDocs = docFiles.filter(df => {
      if (modNum === 1 && lesNum === 1) return true;
      return df.includes(tagPattern1);
    });

    const materials = matchingDocs.map(df => ({
      id: 'mat-' + slugify(df),
      title: df.replace(/\.[^/.]+$/, ''),
      type: path.extname(df).slice(1).toLowerCase(),
      relative_path: `AI LAB/IA-LAND/${modDirName}/${df}`
    }));

    if (modNum === 1 && lesNum === 1 && ialandRootMaterials.length > 0) {
      materials.push(...ialandRootMaterials);
    }

    modLessons.push({
      id: lessonId,
      lesson_id: lessonId,
      title: lessonTitle,
      display_title: lessonTitle,
      order: lIdx + 1,
      duration_seconds: dur,
      duration_formatted: formatDuration(dur),
      video_path: relVid,
      relative_path: relVid,
      materials
    });
  });

  ialandModules.push({
    id: `course-ia-land-mod-${String(mIdx + 1).padStart(2, '0')}`,
    module_id: `course-ia-land-mod-${String(mIdx + 1).padStart(2, '0')}`,
    title: ialandModTitles[modDirName] || modDirName,
    display_title: ialandModTitles[modDirName] || modDirName,
    order: mIdx + 1,
    lessons_count: modLessons.length,
    duration_seconds: modSec,
    duration_formatted: formatDuration(modSec),
    lessons: modLessons
  });
});

const ialandCover = generateCover(ialandFirstVideo, 'cover-ia-land.jpg');

const ialandCourse = {
  id: 'course-ia-land',
  slug: 'ia-land',
  raw_title: 'IA-LAND',
  display_title: 'IA-LAND — Landing Pages de Alta Conversão com IA',
  detected_title: 'IA-LAND',
  description: 'Método completo para criar landing pages de alta conversão com Inteligência Artificial: engenharia reversa da oferta, blueprint estrutural no Lovable, direção visual, prompts e construção guiada seção por seção.',
  provider: 'AI LAB',
  categories: ['ia-llms', 'web-apps', 'design-artes'],
  detected_categories: ['ia-llms', 'web-apps', 'design-artes'],
  tags: ['IA-LAND', 'Landing Page', 'Conversão', 'Lovable', 'Copywriting', 'Design Visual', 'AI LAB', 'Web Design'],
  detected_tags: ['Landing Page', 'IA', 'Web Design'],
  relative_path: 'AI LAB/IA-LAND',
  modules_count: ialandModules.length,
  lessons_count: ialandTotalLessons,
  total_duration_seconds: ialandTotalSec,
  total_duration_formatted: formatDuration(ialandTotalSec),
  cover_image: ialandCover || '/covers/default.jpg',
  is_featured: true,
  is_project: false,
  is_comece_por_aqui: false,
  is_hidden: false,
  classification_source: 'manual',
  source: 'ailab',
  modules: ialandModules
};

console.log(`IA-LAND ready: ${ialandCourse.modules_count} modules, ${ialandCourse.lessons_count} lessons, ${ialandCourse.total_duration_formatted}`);

// =========================================================================
// 2. Web Designer do Futuro (AI LAB/Web Designer do Futuro)
// =========================================================================
console.log('\n--- Processing Web Designer do Futuro ---');
const wdfRoot = path.join(coursesRoot, 'AI LAB', 'Web Designer do Futuro');
const wdfModDirs = fs.readdirSync(wdfRoot, { withFileTypes: true })
  .filter(d => d.isDirectory() && !['scripts', '_transcode_tmp'].includes(d.name))
  .map(d => d.name)
  .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

let wdfTotalSec = 0;
let wdfTotalLessons = 0;
let wdfFirstVideo = '';
const wdfModules = [];

function collectLessonsRecursive(dir, relPrefix, topicPrefix = '') {
  const results = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  const directVideos = entries.filter(e => e.isFile() && videoExts.has(path.extname(e.name).toLowerCase()));
  const directMaterials = entries.filter(e => e.isFile() && materialExts.has(path.extname(e.name).toLowerCase()));
  const subDirs = entries.filter(e => e.isDirectory() && !['scripts', '_transcode_tmp'].includes(e.name));

  for (const vid of directVideos) {
    results.push({
      videoName: vid.name,
      fullPath: path.join(dir, vid.name),
      relPath: `${relPrefix}/${vid.name}`,
      topicPrefix,
      materials: directMaterials.map(m => ({
        id: 'mat-' + slugify(m.name),
        title: m.name.replace(/\.[^/.]+$/, ''),
        type: path.extname(m.name).slice(1).toLowerCase(),
        relative_path: `${relPrefix}/${m.name}`
      }))
    });
  }

  for (const sub of subDirs) {
    // Only use sub.name as topicPrefix if it contains further subdirs (e.g. Module 3 projects)
    const subFull = path.join(dir, sub.name);
    const subEntries = fs.readdirSync(subFull, { withFileTypes: true });
    const hasNestedDirs = subEntries.some(e => e.isDirectory());
    const nextTopic = hasNestedDirs ? sub.name : topicPrefix;
    results.push(...collectLessonsRecursive(subFull, `${relPrefix}/${sub.name}`, nextTopic));
  }

  return results;
}

wdfModDirs.forEach((modDirName, mIdx) => {
  const fullModDir = path.join(wdfRoot, modDirName);
  const rawLessons = collectLessonsRecursive(fullModDir, `AI LAB/Web Designer do Futuro/${modDirName}`);

  let modSec = 0;
  const modLessons = [];

  rawLessons.forEach((item, lIdx) => {
    if (!wdfFirstVideo) wdfFirstVideo = item.fullPath;
    const dur = getDuration(item.fullPath);
    modSec += dur;
    wdfTotalSec += dur;
    wdfTotalLessons++;

    let baseTitle = item.videoName.replace(/\.[^/.]+$/, '');
    const lessonTitle = item.topicPrefix ? `[${item.topicPrefix}] ${baseTitle}` : baseTitle;
    const lessonId = `course-web-designer-do-futuro-mod-${String(mIdx + 1).padStart(2, '0')}-les-${String(lIdx + 1).padStart(2, '0')}`;

    durations[lessonId] = dur;
    durations[item.relPath] = dur;
    durations[item.videoName] = dur;

    modLessons.push({
      id: lessonId,
      lesson_id: lessonId,
      title: lessonTitle,
      display_title: lessonTitle,
      order: lIdx + 1,
      duration_seconds: dur,
      duration_formatted: formatDuration(dur),
      video_path: item.relPath,
      relative_path: item.relPath,
      materials: item.materials
    });
  });

  wdfModules.push({
    id: `course-web-designer-do-futuro-mod-${String(mIdx + 1).padStart(2, '0')}`,
    module_id: `course-web-designer-do-futuro-mod-${String(mIdx + 1).padStart(2, '0')}`,
    title: modDirName,
    display_title: modDirName,
    order: mIdx + 1,
    lessons_count: modLessons.length,
    duration_seconds: modSec,
    duration_formatted: formatDuration(modSec),
    lessons: modLessons
  });
});

const wdfCover = generateCover(wdfFirstVideo, 'cover-web-designer-do-futuro.jpg');

const wdfCourse = {
  id: 'course-web-designer-do-futuro',
  slug: 'web-designer-do-futuro',
  raw_title: 'Web Designer do Futuro',
  display_title: 'Web Designer do Futuro — Sites & Experiências 3D com IA',
  detected_title: 'Web Designer do Futuro',
  description: 'Formação completa em Web Design potencializado por Inteligência Artificial: Google Antigravity, Claude Code, Skills, Design Systems, animações, elementos 3D interativos, portfólio no Behance e prospecção magnética de clientes.',
  provider: 'AI LAB',
  categories: ['web-apps', 'design-artes', 'ia-llms', 'negocios-financas'],
  detected_categories: ['web-apps', 'design-artes', 'ia-llms'],
  tags: ['Web Design', 'Google Antigravity', 'Claude Code', 'Skills', 'Design System', '3D', 'Behance', 'Prospecção', 'AI LAB'],
  detected_tags: ['Web Design', 'IA', 'Design System'],
  relative_path: 'AI LAB/Web Designer do Futuro',
  modules_count: wdfModules.length,
  lessons_count: wdfTotalLessons,
  total_duration_seconds: wdfTotalSec,
  total_duration_formatted: formatDuration(wdfTotalSec),
  cover_image: wdfCover || '/covers/default.jpg',
  is_featured: true,
  is_project: false,
  is_comece_por_aqui: false,
  is_hidden: false,
  classification_source: 'manual',
  source: 'ailab',
  modules: wdfModules
};

console.log(`Web Designer do Futuro ready: ${wdfCourse.modules_count} modules, ${wdfCourse.lessons_count} lessons, ${wdfCourse.total_duration_formatted}`);

// =========================================================================
// 3. Fix legacy category IDs on active courses so all appear in filters
// =========================================================================
const legacyCatMap = {
  'ia': 'ia-llms',
  'dados-datascience': 'dados-ml',
  'python': 'programacao-python',
  'automacao-agentes': 'agentes-automacao',
  'web-vibe-coding': 'web-apps',
  'programacao-dev': 'web-apps',
  'desenvolvimento-pessoal': 'carreira-pessoal',
  'saude-lifestyle': 'saude-bem-estar',
  'financas-investimentos': 'negocios-financas'
};
const validCatIds = new Set(catalog.categories.map(c => c.id));

let fixedCatsCount = 0;
for (const c of catalog.courses) {
  if (!Array.isArray(c.categories)) continue;
  const mapped = [];
  for (const cat of c.categories) {
    let target = legacyCatMap[cat] || cat;
    if (cat === 'projetos') {
      target = c.id.includes('retoucher') ? 'design-artes' : 'agentes-automacao';
    }
    if (cat === 'formacoes-trilhas') {
      target = c.id.includes('artista') ? 'design-artes' : 'agentes-automacao';
    }
    if (validCatIds.has(target) && !mapped.includes(target)) {
      mapped.push(target);
    }
  }
  if (JSON.stringify(mapped) !== JSON.stringify(c.categories)) {
    c.categories = mapped;
    fixedCatsCount++;
  }
}
console.log(`Normalized legacy categories on ${fixedCatsCount} courses.`);

// =========================================================================
// 4. Save catalog & durations
// =========================================================================
catalog.courses = catalog.courses.filter(c =>
  c.id !== ialandCourse.id && c.slug !== ialandCourse.slug &&
  c.id !== wdfCourse.id && c.slug !== wdfCourse.slug
);
catalog.courses.push(ialandCourse, wdfCourse);

fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2), 'utf8');
fs.writeFileSync(durationsPath, JSON.stringify(durations, null, 2), 'utf8');

console.log(`Saved catalog.json (${catalog.courses.length} total courses) and video_durations.json (${Object.keys(durations).length} keys).`);
