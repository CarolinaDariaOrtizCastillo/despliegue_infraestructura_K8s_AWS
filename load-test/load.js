import http from 'k6/http';
import { check, sleep } from 'k6';

// Uso:
// k6 run -e BASE_URL=http://<URL_DEL_ALB> load-test/load.js
const BASE_URL = __ENV.BASE_URL || 'http://localhost:8080';

export const options = {
  stages: [
    { duration: '30s', target: 30 },  // Rampa de subida
    { duration: '3m', target: 80 },   // Carga sostenida >= 3 minutos para disparar HPA
    { duration: '30s', target: 0 },   // Rampa de bajada para observar desescalado
  ],
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<1500'],
  },
};

export default function () {
  const res = http.get(`${BASE_URL}/api/products`);
  check(res, {
    'status es 200': (r) => r.status === 200,
  });
  sleep(0.05);
}
