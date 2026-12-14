import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';

const categoryMap = {
  1167: [1, 'Зимняя'],
  1168: [1, 'Летняя'],
  1169: [2, 'Зимняя'],
  1170: [2, 'Летняя'],
  1171: [3, 'Зимняя'],
  1172: [3, 'Летняя'],
  1173: [4, 'Зимняя'],
  1174: [4, 'Летняя'],
};

function normalize(value = '') {
  return String(value).toLocaleLowerCase('ru').trim().replace(/ё/g, 'е');
}

function categoryInfo(course) {
  const mapped = categoryMap[Number(course.categoryid)];
  if (mapped) return { year: mapped[0], semester: mapped[1] };

  const name = normalize(course.categoryname || '');
  const yearMatch = name.match(/(?:^|\D)([1-4])\s*(?:курс|course)/);
  const semester = name.includes('зим') ? 'Зимняя' : name.includes('лет') ? 'Летняя' : '';
  return {
    year: yearMatch ? Number(yearMatch[1]) : null,
    semester,
  };
}

function App() {
  const [sessionId, setSessionId] = useState(() => sessionStorage.getItem('moodleui_session') || '');
  const [username, setUsername] = useState(() => sessionStorage.getItem('moodleui_username') || '');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [courses, setCourses] = useState([]);
  const [selectedCourse, setSelectedCourse] = useState(null);
  const [items, setItems] = useState([]);
  const [query, setQuery] = useState('');
  const [documentQuery, setDocumentQuery] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [semesterFilter, setSemesterFilter] = useState('');
  const [tab, setTab] = useState('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const documentSearchRef = useRef(null);

  useEffect(() => {
    function onKeyDown(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        documentSearchRef.current?.focus();
      }
      if (event.key === 'Escape') setSidebarOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!sessionId) return;
    setLoading(true);
    setError('');
    api.courses(sessionId)
      .then((result) => {
        const list = Array.isArray(result) ? result : [];
        setCourses(list);
        setSelectedCourse((current) => current || list[0] || null);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId || !selectedCourse?.id) return;
    setItems([]);
    setLoading(true);
    setError('');
    api.courseFiles(sessionId, selectedCourse.id)
      .then((result) => setItems(result?.items || []))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [sessionId, selectedCourse]);

  const filteredCourses = useMemo(() => {
    return courses.filter((course) => {
      const textMatch = normalize(course.fullname || course.shortname).includes(normalize(query));
      const info = categoryInfo(course);
      const yearMatch = !yearFilter || String(info.year) === yearFilter;
      const semesterMatch = !semesterFilter || info.semester === semesterFilter;
      return textMatch && yearMatch && semesterMatch;
    });
  }, [courses, query, yearFilter, semesterFilter]);

  const documents = useMemo(() => items.filter((item) => item.type === 'document'), [items]);
  const assignments = useMemo(() => items.filter((item) => item.type === 'assign'), [items]);
  const quizzes = useMemo(() => items.filter((item) => item.type === 'quiz'), [items]);

  const visibleItems = useMemo(() => {
    if (tab === 'documents') {
      return documents.filter((item) => normalize(item.name).includes(normalize(documentQuery)));
    }
    if (tab === 'assignments') return assignments;
    if (tab === 'quizzes') return quizzes;
    return items.filter((item) =>
      item.type !== 'document' ||
      normalize(item.name).includes(normalize(documentQuery))
    );
  }, [tab, items, documents, assignments, quizzes, documentQuery]);

  async function handleLogin(event) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const result = await api.login(login, password);
      sessionStorage.setItem('moodleui_session', result.sessionId);
      sessionStorage.setItem('moodleui_username', result.username);
      setSessionId(result.sessionId);
      setUsername(result.username);
      setPassword('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function logout() {
    try {
      await api.logout(sessionId);
    } catch {
      // Clear this browser session even if the API is currently unreachable.
    }
    sessionStorage.removeItem('moodleui_session');
    sessionStorage.removeItem('moodleui_username');
    setSessionId('');
    setUsername('');
    setCourses([]);
    setSelectedCourse(null);
    setItems([]);
  }

  if (!sessionId) {
    return (
      <main className="login-screen">
        <form className="login-card glass" onSubmit={handleLogin}>
          <div className="brand-mark">M</div>
          <p className="eyebrow">ПГУТИ · MOODLE</p>
          <h1>Ваш учебный кабинет</h1>
          <p className="muted">Войдите с учётными данными портала Moodle.</p>
          <label>Логин Moodle<input value={login} onChange={(event) => setLogin(event.target.value)} autoComplete="username" required /></label>
          <label>Пароль<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required /></label>
          {error && <p className="error">{error}</p>}
          <button className="primary-button" disabled={loading}>{loading ? 'Вход…' : 'Войти в Moodle'}</button>
          <p className="fine-print">Пароль отправляется только на backend для получения Moodle-токена и не сохраняется.</p>
        </form>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand"><span className="brand-mark small">M</span><strong>MoodleUI</strong><span className="brand-divider">/</span><span className="muted">ПГУТИ</span></div>
        <div className="topbar-actions">
          <button className="mobile-subjects" onClick={() => setSidebarOpen(true)}>☰ Предметы</button>
          <span className="user-chip">{username}</span>
          <button className="ghost-button" onClick={logout}>Выйти</button>
        </div>
      </header>

      {sidebarOpen && <button className="scrim" aria-label="Закрыть список предметов" onClick={() => setSidebarOpen(false)} />}
      <aside className={'sidebar ' + (sidebarOpen ? 'sidebar-open' : '')}>
        <div className="sidebar-heading"><div><p className="eyebrow">ОБУЧЕНИЕ</p><h2>Предметы</h2></div><span className="count-pill">{filteredCourses.length}</span></div>
        <input className="search-input" placeholder="Поиск предмета…" value={query} onChange={(event) => setQuery(event.target.value)} />
        <div className="filter-row">
          <select aria-label="Курс" value={yearFilter} onChange={(event) => setYearFilter(event.target.value)}>
            <option value="">Все курсы</option>
            {[1, 2, 3, 4].map((year) => <option key={year} value={String(year)}>{year} курс</option>)}
          </select>
          <select aria-label="Сессия" value={semesterFilter} onChange={(event) => setSemesterFilter(event.target.value)}>
            <option value="">Все сессии</option>
            <option value="Зимняя">Зимняя</option>
            <option value="Летняя">Летняя</option>
          </select>
        </div>
        <div className="course-list">
          {filteredCourses.map((course) => (
            <button key={course.id} className={'course-button ' + (selectedCourse?.id === course.id ? 'active' : '')} onClick={() => { setSelectedCourse(course); setSidebarOpen(false); setTab('all'); }}>
              <span className="course-icon">▤</span>
              <span className="course-title">{course.fullname || course.shortname}</span>
            </button>
          ))}
          {!filteredCourses.length && <p className="muted empty-state">Предметы не найдены.</p>}
        </div>
      </aside>

      <main className="main-content">
        <div className="content-heading">
          <div>
            <p className="eyebrow">УЧЕБНЫЕ МАТЕРИАЛЫ</p>
            <h1>{selectedCourse?.fullname || 'Выберите предмет'}</h1>
            <p className="muted">{selectedCourse?.categoryname || 'Материалы курса и задания'}</p>
          </div>
          <span className="course-status">Moodle · синхронизация по запросу</span>
        </div>

        <div className="tabs" role="tablist" aria-label="Тип материалов">
          <button className={tab === 'all' ? 'tab active' : 'tab'} onClick={() => setTab('all')}>Все материалы <b>{items.length}</b></button>
          <button className={tab === 'documents' ? 'tab active' : 'tab'} onClick={() => setTab('documents')}>Документы <b>{documents.length}</b></button>
          <button className={tab === 'assignments' ? 'tab active' : 'tab'} onClick={() => setTab('assignments')}>Задания <b>{assignments.length}</b></button>
          <button className={tab === 'quizzes' ? 'tab active' : 'tab'} onClick={() => setTab('quizzes')}>Тесты <b>{quizzes.length}</b></button>
        </div>

        <div className="toolbar">
          <div><h2>{tab === 'all' ? 'Все материалы' : tab === 'documents' ? 'Документы' : tab === 'assignments' ? 'Задания' : 'Тесты'}</h2><p className="muted">{visibleItems.length} элементов</p></div>
          {(tab === 'all' || tab === 'documents') && <input ref={documentSearchRef} className="document-search" placeholder="Поиск документов · Ctrl K" value={documentQuery} onChange={(event) => setDocumentQuery(event.target.value)} />}
        </div>

        {error && <div className="error-banner">{error}<button onClick={() => setError('')}>×</button></div>}
        {loading && <div className="loading-line">Загружаем данные Moodle…</div>}
        {!loading && visibleItems.length === 0 && <div className="empty-panel glass"><span className="empty-icon">⌁</span><h3>Пока ничего нет</h3><p className="muted">В этом разделе пока не найдено материалов.</p></div>}

        <div className="material-grid">
          {visibleItems.map((item) => {
            const interactive = item.type !== 'document';
            return (
              <article className="material-card glass" key={item.id}>
                <div className={'file-icon ' + (interactive ? 'interactive' : '')}>{item.type === 'assign' ? '✓' : item.type === 'quiz' ? '◇' : 'DOC'}</div>
                <div className="material-info">
                  <h3>{item.name}</h3>
                  <p className="muted">{item.section || item.assignmentName || (item.mimetype || 'Учебный материал')}</p>
                </div>
                {interactive
                  ? <a className="open-link" href={item.url} target="_blank" rel="noreferrer">Открыть ↗</a>
                  : <a className="download-link" href={api.downloadUrl(sessionId, item.fileUrl)}>Скачать ↓</a>}
              </article>
            );
          })}
        </div>
      </main>
    </div>
  );
}

export default App;
