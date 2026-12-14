import axios from 'axios';
import cors from 'cors';
import express from 'express';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const MOODLE_URL = (process.env.MOODLE_URL || 'https://moodle.psuti.ru').replace(/\/+$/, '');
const SESSIONS_FILE = path.resolve(process.env.SESSIONS_FILE || './sessions.json');
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const allowedOrigins = (process.env.CORS_ORIGINS || 'http://127.0.0.1:5173,http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const sessions = new Map();
let writeQueue = Promise.resolve();

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error('CORS origin is not allowed'));
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'X-Session-Id'],
}));
app.use(express.json({ limit: '20kb' }));

function sessionIdFromRequest(req) {
  return req.get('X-Session-Id') || req.query.sessionId;
}

function requireSession(req, res, next) {
  const sessionId = sessionIdFromRequest(req);
  const session = typeof sessionId === 'string' ? sessions.get(sessionId) : null;

  if (!session) {
    return res.status(401).json({ error: 'Сессия не найдена. Авторизуйтесь заново.' });
  }

  req.moodleSession = session;
  req.sessionId = sessionId;
  next();
}

function buildMoodleParams(values) {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === null) continue;

    if (Array.isArray(value)) {
      value.forEach((entry, index) => params.append(key + '[' + index + ']', String(entry)));
    } else {
      params.append(key, String(value));
    }
  }

  return params;
}

async function moodleWebservice(session, wsfunction, values = {}) {
  const params = buildMoodleParams({
    wstoken: session.token,
    wsfunction,
    moodlewsrestformat: 'json',
    ...values,
  });

  const response = await axios.get(MOODLE_URL + '/webservice/rest/server.php', {
    params,
    timeout: 30000,
    headers: { 'User-Agent': USER_AGENT },
  });

  if (response.data?.exception || response.data?.errorcode) {
    const message = response.data.message || response.data.error || 'Ошибка Moodle Web Service';
    const error = new Error(message);
    error.status = 502;
    throw error;
  }

  return response.data;
}

async function persistSessions() {
  const snapshot = JSON.stringify(Object.fromEntries(sessions), null, 2);

  writeQueue = writeQueue.catch(() => {}).then(async () => {
    await mkdir(path.dirname(SESSIONS_FILE), { recursive: true });
    const temporaryFile = SESSIONS_FILE + '.' + process.pid + '.tmp';
    await writeFile(temporaryFile, snapshot, { encoding: 'utf8', mode: 0o600 });
    await rename(temporaryFile, SESSIONS_FILE);
  });

  return writeQueue;
}

async function loadSessions() {
  try {
    const raw = await readFile(SESSIONS_FILE, 'utf8');
    const stored = JSON.parse(raw);

    for (const [sessionId, session] of Object.entries(stored)) {
      if (session?.token && session?.username) {
        sessions.set(sessionId, session);
      }
    }
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw new Error('Не удалось прочитать sessions.json: ' + error.message);
    }
  }
}

function normalizeFileName(rawName) {
  try {
    return decodeURIComponent(rawName);
  } catch {
    return rawName;
  }
}

function addDocument(items, seen, file, extra = {}) {
  if (!file?.fileurl || !file?.filename) return;

  const key = file.fileurl.split('?')[0];
  if (seen.has(key)) return;
  seen.add(key);

  items.push({
    id: key,
    type: 'document',
    name: file.filename,
    filename: file.filename,
    fileUrl: file.fileurl,
    mimetype: file.mimetype || '',
    filesize: file.filesize || null,
    ...extra,
  });
}

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'moodleui-api' });
});

app.post('/api/login', async (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');

  if (!username || !password) {
    return res.status(400).json({ error: 'Введите логин и пароль Moodle.' });
  }

  try {
    // Official Moodle mobile-app token gateway. Login HTML and logintoken are not parsed.
    const response = await axios.get(MOODLE_URL + '/login/token.php', {
      params: {
        username,
        password,
        service: 'moodle_mobile_app',
      },
      timeout: 20000,
      headers: { 'User-Agent': USER_AGENT },
    });

    const token = response.data?.token;
    if (!token || response.data?.error) {
      return res.status(401).json({
        error: response.data?.error || 'Moodle не выдал токен. Проверьте логин, пароль и доступность mobile service.',
      });
    }

    const sessionId = randomUUID();
    sessions.set(sessionId, {
      token,
      username,
      createdAt: new Date().toISOString(),
    });

    try {
      await persistSessions();
    } catch (error) {
      sessions.delete(sessionId);
      console.error('Session persistence failed:', error.message);
      return res.status(500).json({ error: 'Не удалось сохранить серверную сессию.' });
    }

    return res.json({
      sessionId,
      username,
      fullname: response.data?.fullname || username,
    });
  } catch (error) {
    console.error('Moodle login failed:', error.message);
    return res.status(502).json({ error: 'Не удалось связаться с Moodle. Проверьте доступность портала и попробуйте позже.' });
  }
});

app.post('/api/logout', requireSession, async (req, res) => {
  sessions.delete(req.sessionId);

  try {
    await persistSessions();
    return res.json({ success: true });
  } catch (error) {
    console.error('Session removal failed:', error.message);
    return res.status(500).json({ error: 'Не удалось удалить серверную сессию.' });
  }
});

app.get('/api/courses', requireSession, async (req, res) => {
  try {
    const siteInfo = await moodleWebservice(req.moodleSession, 'core_webservice_get_site_info');
    const userId = siteInfo?.userid;

    if (!userId) {
      return res.status(502).json({ error: 'Moodle не вернул userid.' });
    }

    const courses = await moodleWebservice(
      req.moodleSession,
      'core_enrol_get_users_courses',
      { userid: userId },
    );

    const courseList = Array.isArray(courses) ? courses : [];
    const courseIds = courseList.map((course) => course.id).filter(Boolean);
    let detailedCourses = [];

    if (courseIds.length) {
      // Only request category details for this student's enrolled course IDs.
      const fields = { field: 'id' };
      courseIds.forEach((id, index) => {
        fields['value[' + index + ']'] = id;
      });

      const details = await moodleWebservice(
        req.moodleSession,
        'core_course_get_courses_by_field',
        fields,
      );

      detailedCourses = Array.isArray(details?.courses) ? details.courses : [];
    }

    const detailsById = new Map(detailedCourses.map((course) => [Number(course.id), course]));
    const enriched = courseList.map((course) => {
      const details = detailsById.get(Number(course.id)) || {};
      return {
        ...course,
        categoryid: details.categoryid ?? course.categoryid ?? null,
        categoryname: details.categoryname ?? course.categoryname ?? '',
      };
    });

    return res.json(enriched);
  } catch (error) {
    console.error('Courses fetch failed:', error.message);
    return res.status(error.status || 502).json({ error: error.message || 'Не удалось получить курсы Moodle.' });
  }
});

app.get('/api/courses/:id/files', requireSession, async (req, res) => {
  const courseId = Number(req.params.id);
  if (!Number.isInteger(courseId) || courseId <= 0) {
    return res.status(400).json({ error: 'Некорректный ID курса.' });
  }

  try {
    const [sections, assignmentData] = await Promise.all([
      moodleWebservice(req.moodleSession, 'core_course_get_contents', { courseid: courseId }),
      moodleWebservice(req.moodleSession, 'mod_assign_get_assignments', { courseids: [courseId] })
        .catch((error) => {
          // Assignment files may be unavailable if this Moodle service is not granted.
          console.warn('Assignment attachments unavailable:', error.message);
          return { courses: [] };
        }),
    ]);

    const items = [];
    const seenFiles = new Set();

    for (const section of Array.isArray(sections) ? sections : []) {
      for (const module of section.modules || []) {
        const common = {
          cmid: module.id,
          section: section.name || '',
          url: module.url || '',
        };

        if (module.modname === 'assign') {
          items.push({
            id: 'assign-' + module.id,
            type: 'assign',
            name: '[ASSIGN] ' + (module.name || 'Задание'),
            url: module.url || '',
            cmid: module.id,
            section: section.name || '',
          });
        } else if (module.modname === 'quiz') {
          items.push({
            id: 'quiz-' + module.id,
            type: 'quiz',
            name: '[QUIZ] ' + (module.name || 'Тест'),
            url: module.url || '',
            cmid: module.id,
            section: section.name || '',
          });
        }

        // Resource and folder modules expose their files through course contents.
        if (module.modname === 'resource' || module.modname === 'folder') {
          for (const content of module.contents || []) {
            if (content.type === 'file' || content.filename) {
              addDocument(items, seenFiles, content, common);
            }
          }
        }
      }
    }

    const assignmentCourses = Array.isArray(assignmentData?.courses) ? assignmentData.courses : [];
    for (const course of assignmentCourses) {
      if (Number(course.id) !== courseId) continue;

      for (const assignment of course.assignments || []) {
        for (const attachment of assignment.introattachments || []) {
          addDocument(items, seenFiles, attachment, {
            cmid: assignment.cmid,
            assignmentName: assignment.name || '',
            source: 'assignment-introattachment',
          });
        }
      }
    }

    return res.json({ courseId, items });
  } catch (error) {
    console.error('Course files fetch failed:', error.message);
    return res.status(error.status || 502).json({ error: error.message || 'Не удалось получить материалы курса.' });
  }
});

app.get('/api/download', requireSession, async (req, res) => {
  const fileUrl = req.query.fileUrl;

  if (typeof fileUrl !== 'string' || !fileUrl) {
    return res.status(400).json({ error: 'Не указана ссылка на файл.' });
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(fileUrl);
  } catch {
    return res.status(400).json({ error: 'Некорректная ссылка на файл.' });
  }

  const allowedHost = new URL(MOODLE_URL).host;
  if (parsedUrl.protocol !== 'https:' || parsedUrl.host !== allowedHost) {
    return res.status(400).json({ error: 'Разрешены только HTTPS-ссылки с домена Moodle ПГУТИ.' });
  }

  // Drop Moodle's possibly expired query string; attach the active webservice token below.
  parsedUrl.search = '';
  parsedUrl.hash = '';

  if (
    parsedUrl.pathname.includes('/mod_assign/') &&
    parsedUrl.pathname.includes('/pluginfile.php/') &&
    !parsedUrl.pathname.includes('/webservice/pluginfile.php/')
  ) {
    parsedUrl.pathname = parsedUrl.pathname.replace(
      '/pluginfile.php/',
      '/webservice/pluginfile.php/',
    );
  }

  const lastSegment = parsedUrl.pathname.split('/').filter(Boolean).pop() || 'download';
  const fileName = normalizeFileName(lastSegment)
    .replace(/[\r\n"]/g, '_')
    .trim() || 'download';

  try {
    const upstream = await axios.get(parsedUrl.toString(), {
      params: { token: req.moodleSession.token },
      responseType: 'stream',
      timeout: 60000,
      headers: { 'User-Agent': USER_AGENT },
      validateStatus: (status) => status >= 200 && status < 300,
    });

    res.status(200);
    res.setHeader('Content-Type', upstream.headers['content-type'] || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      "attachment; filename*=UTF-8''" + encodeURIComponent(fileName),
    );

    if (upstream.headers['content-length']) {
      res.setHeader('Content-Length', upstream.headers['content-length']);
    }

    upstream.data.on('error', (error) => {
      console.error('File stream failed:', error.message);
      if (!res.headersSent) res.status(502);
      res.destroy(error);
    });

    upstream.data.pipe(res);
  } catch (error) {
    console.error('File download failed:', error.message);
    if (!res.headersSent) {
      return res.status(502).json({ error: 'Не удалось скачать файл из Moodle.' });
    }
    res.destroy(error);
  }
});

app.use((error, _req, res, _next) => {
  console.error('Unhandled API error:', error.message);
  if (res.headersSent) return;
  res.status(500).json({ error: 'Внутренняя ошибка сервера.' });
});

await loadSessions();

app.listen(PORT, HOST, () => {
  console.log('MoodleUI API listening at http://' + HOST + ':' + PORT);
  console.log('Allowed browser origins:', allowedOrigins.join(', '));
});
