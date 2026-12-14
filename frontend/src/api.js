export const API_URL = (
  import.meta.env.VITE_API_URL || 'http://127.0.0.1:3000'
).replace(/\/+$/, '');

async function request(path, options = {}) {
  const response = await fetch(API_URL + path, options);
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json()
    : null;

  if (!response.ok) {
    throw new Error(data?.error || 'Ошибка API: ' + response.status);
  }

  return data;
}

export const api = {
  login(username, password) {
    return request('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
  },

  courses(sessionId) {
    return request('/api/courses', {
      headers: { 'X-Session-Id': sessionId },
    });
  },

  courseFiles(sessionId, courseId) {
    return request('/api/courses/' + encodeURIComponent(courseId) + '/files', {
      headers: { 'X-Session-Id': sessionId },
    });
  },

  logout(sessionId) {
    return request('/api/logout', {
      method: 'POST',
      headers: { 'X-Session-Id': sessionId },
    });
  },

  downloadUrl(sessionId, fileUrl) {
    const params = new URLSearchParams({ sessionId, fileUrl });
    return API_URL + '/api/download?' + params.toString();
  },
};
