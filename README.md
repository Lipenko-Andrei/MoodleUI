# MoodleUI — альтернативный клиент Moodle ПГУТИ

Проект разделён на два независимых приложения:

- `frontend/` — React + Vite. Собирается в статические файлы и публикуется на GitHub Pages.
- корень репозитория — Express API. Запускается отдельно на Node.js-хостинге и обращается к Moodle ПГУТИ.

GitHub Pages не запускает Node.js. Поэтому публикация фронтенда и запуск backend — два разных деплоя.

## Структура

```text
MoodleUI/
├── .github/workflows/deploy.yml
├── frontend/
│   ├── src/
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── server.js
├── package.json
├── .env.example
└── .gitignore
```

## 1. Локальный запуск

Требуется Node.js 22.12+.

Backend:

```bash
npm install
cp .env.example .env
npm start
```

Frontend в отдельном терминале:

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Локальный frontend работает на `http://localhost:5173`, backend — на `http://localhost:3000`.

## 2. Публикация frontend через GitHub Actions

1. Откройте репозиторий → **Settings → Pages**.
2. В **Build and deployment → Source** выберите **GitHub Actions**.
3. Откройте **Settings → Secrets and variables → Actions → Variables**.
4. Создайте repository variable `VITE_API_URL` со значением публичного HTTPS URL backend, например `https://moodleui-api.onrender.com`.
5. Отправьте изменения в ветку `main` или запустите workflow вручную во вкладке **Actions**.

Workflow собирает только `frontend/` и публикует `frontend/dist`. Для этого репозитория адрес сайта будет иметь вид:

`https://lipenko-andrei.github.io/MoodleUI/`

Vite автоматически выбирает base path по переменной `GITHUB_REPOSITORY`.

## 3. Отдельный backend-хостинг на Render

Render — один из вариантов размещения Node.js API. Это отдельный постоянно работающий веб-сервис с собственным публичным URL. Браузер загружает React с GitHub Pages, а запросы `/api/*` отправляет на этот URL.

1. Создайте аккаунт на [Render](https://render.com/).
2. Нажмите **New → Web Service** и подключите репозиторий `Lipenko-Andrei/MoodleUI`.
3. Укажите ветку `main`.
4. Настройте:
   - **Root Directory:** оставить пустым (корень репозитория).
   - **Runtime:** Node.
   - **Build Command:** `npm install`.
   - **Start Command:** `npm start`.
   - **Health Check Path:** `/health`.
5. В **Environment** добавьте:
   - `NODE_ENV` = `production`
   - `MOODLE_URL` = `https://moodle.psuti.ru`
   - `CORS_ORIGINS` = `https://lipenko-andrei.github.io,http://localhost:5173`
   - `SESSIONS_FILE` = `/var/data/sessions.json`
6. В настройках сервиса подключите **Persistent Disk** с mount path `/var/data`.
7. Запустите деплой. После успешного запуска проверьте `https://ВАШ-СЕРВИС.onrender.com/health`.
8. Скопируйте URL сервиса в GitHub repository variable `VITE_API_URL`. После изменения переменной перезапустите workflow Pages.

**Важно о стоимости и хранении:** обычная файловая система Render эфемерна, а Persistent Disk доступен на платных веб-сервисах. Без диска `sessions.json` может исчезнуть при перезапуске или новом деплое. Перед включением диска проверьте актуальную цену и условия Render. Альтернатива — вынести сессии в постоянную базу данных (например, PostgreSQL), адаптировав хранилище backend.

Актуальные инструкции:
- [Render: Node/Express](https://render.com/docs/deploy-node-express-app)
- [Render: Web Services](https://render.com/docs/web-services)
- [Render: Persistent Disks](https://render.com/docs/disks)
- [Render: Environment Variables](https://render.com/docs/configure-environment-variables)

## 4. API и Moodle

- `POST /api/login` получает Moodle token через `/login/token.php`, не разбирая HTML формы входа.
- `GET /api/courses` получает userid, курсы пользователя и затем дополняет их категориями.
- `GET /api/courses/:id/files` собирает файлы курса и вложения заданий.
- `GET /api/download?sessionId=...&fileUrl=...` проксирует файл через backend и передаёт Moodle token сервером.

Moodle token хранится только на backend в `sessions.json`. Пароли не сохраняются. Не коммитьте `.env`, `sessions.json` и другие секреты.

## 5. Важные замечания перед публичным запуском

Этот репозиторий содержит начальный, настраиваемый каркас приложения. Перед использованием с реальными аккаунтами проверьте доступность перечисленных Moodle web service functions для мобильного токена и убедитесь, что Moodle Web Services разрешены администратором портала. Никогда не публикуйте токены или содержимое `sessions.json`.

GitHub Pages — публичный статический хостинг. Любой ключ, записанный в `VITE_*`, попадает в браузерную сборку и не является секретом.
