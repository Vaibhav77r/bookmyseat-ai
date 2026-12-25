import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '10s', target: 25 },
    { duration: '20s', target: 75 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1200'],
    http_req_failed: ['rate<0.02'],
  },
};

const BASE = __ENV.BASE_URL || 'http://localhost:8080';

export default function () {
  const res = http.get(`${BASE}/api/v1/events`);
  check(res, { 'events 200': (r) => r.status === 200 });

  const seats = http.get(`${BASE}/api/v1/events/evt_aurora/seats?showtimeId=st_aur_flash`);
  check(seats, { 'seats 200': (r) => r.status === 200 });

  sleep(0.2);
}
