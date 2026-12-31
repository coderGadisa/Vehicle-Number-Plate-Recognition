'use strict';
/**
 * Backend integration tests — Phase 15 (FEAT-003)
 *
 * Run against a live backend at http://localhost:3001:
 *   node tests/backend/test_routes.js
 *
 * Uses only Node built-ins (fetch, available Node 18+).
 * Prints PASS / FAIL per test, then a final summary line.
 * Exits with code 0 if all pass, code 1 if any fail.
 */

const BASE = 'http://localhost:3001';

let passed = 0;
let failed = 0;

function pass(name) {
  console.log(`PASS: ${name}`);
  passed++;
}

function fail(name, reason) {
  console.log(`FAIL: ${name} — ${reason}`);
  failed++;
}

async function request(method, path, body) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (body !== undefined) {
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}${path}`, opts);
  let data;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, headers: res.headers, data };
}

async function run() {
  // ── 1. Health ─────────────────────────────────────────────────────────────
  {
    const { status, data } = await request('GET', '/api/health');
    if (status === 200 && data && data.gateway === 'ok') {
      pass('Health: GET /api/health → 200, body.gateway === ok');
    } else {
      fail('Health: GET /api/health → 200, body.gateway === ok',
        `status=${status}, gateway=${data && data.gateway}`);
    }
  }

  // ── 2. Security headers ───────────────────────────────────────────────────
  {
    const { headers } = await request('GET', '/api/health');
    if (headers.get('x-content-type-options')) {
      pass('Security headers: x-content-type-options present');
    } else {
      fail('Security headers: x-content-type-options present',
        'x-content-type-options header missing');
    }
  }

  // ── 3. Detection CRUD cycle ───────────────────────────────────────────────
  let detectionId = null;

  {
    const { status, data } = await request('POST', '/api/detections', {
      source: 'upload',
      plate_text: 'AA 12345',
      det_conf: 0.92,
      ocr_conf: 0.88,
      status: 'recognized',
      format_valid: 1,
      total_ms: 350,
    });
    if (status === 201 && data && data.success === true && Number.isInteger(data.id)) {
      detectionId = data.id;
      pass('Detection CRUD: POST /api/detections → 201, success true, id integer');
    } else {
      fail('Detection CRUD: POST /api/detections → 201, success true, id integer',
        `status=${status}, success=${data && data.success}, id=${data && data.id}`);
    }
  }

  {
    const { status, data } = await request('GET', '/api/detections');
    if (status === 200 && data && Array.isArray(data.data && data.data.records)) {
      pass('Detection CRUD: GET /api/detections → 200, records is array');
    } else {
      fail('Detection CRUD: GET /api/detections → 200, records is array',
        `status=${status}, data=${JSON.stringify(data && data.data)}`);
    }
  }

  {
    const { status, data } = await request('GET', '/api/detections/stats/summary');
    if (status === 200 && data && data.data && data.data.total >= 1) {
      pass('Detection CRUD: GET /api/detections/stats/summary → 200, total >= 1');
    } else {
      fail('Detection CRUD: GET /api/detections/stats/summary → 200, total >= 1',
        `status=${status}, total=${data && data.data && data.data.total}`);
    }
  }

  if (detectionId !== null) {
    const { status, data } = await request('GET', `/api/detections/${detectionId}`);
    if (status === 200 && data && data.data && data.data.plate_text === 'AA 12345') {
      pass(`Detection CRUD: GET /api/detections/:id → 200, plate_text matches`);
    } else {
      fail(`Detection CRUD: GET /api/detections/:id → 200, plate_text matches`,
        `status=${status}, plate_text=${data && data.data && data.data.plate_text}`);
    }
  } else {
    fail('Detection CRUD: GET /api/detections/:id → 200, plate_text matches',
      'skipped — no detection id from creation step');
  }

  // ── 4. Detection validation ───────────────────────────────────────────────
  {
    const { status, data } = await request('POST', '/api/detections', {
      source: 'web',
      status: 'recognized',
    });
    if (status === 400) {
      pass('Detection validation: POST with invalid source → 400');
    } else {
      fail('Detection validation: POST with invalid source → 400',
        `status=${status}, error=${JSON.stringify(data && data.error)}`);
    }
  }

  {
    const { status } = await request('POST', '/api/detections', {
      plate_text: 'AB 00001',
      status: 'recognized',
      // missing source
    });
    if (status === 400) {
      pass('Detection validation: POST with missing source → 400');
    } else {
      fail('Detection validation: POST with missing source → 400',
        `status=${status}`);
    }
  }

  // ── 5. Detection delete by id + 404 after ────────────────────────────────
  if (detectionId !== null) {
    const { status } = await request('DELETE', `/api/detections/${detectionId}`);
    if (status === 200) {
      pass('Detection CRUD: DELETE /api/detections/:id → 200');
    } else {
      fail('Detection CRUD: DELETE /api/detections/:id → 200',
        `status=${status}`);
    }

    const { status: status2 } = await request('GET', `/api/detections/${detectionId}`);
    if (status2 === 404) {
      pass('Detection CRUD: GET /api/detections/:id after delete → 404');
    } else {
      fail('Detection CRUD: GET /api/detections/:id after delete → 404',
        `status=${status2}`);
    }
  } else {
    fail('Detection CRUD: DELETE /api/detections/:id → 200', 'skipped');
    fail('Detection CRUD: GET /api/detections/:id after delete → 404', 'skipped');
  }

  // ── 6. Detection clear ────────────────────────────────────────────────────
  {
    const { status } = await request('DELETE', '/api/detections');
    if (status === 400) {
      pass('Detection clear: DELETE /api/detections (no confirm) → 400');
    } else {
      fail('Detection clear: DELETE /api/detections (no confirm) → 400',
        `status=${status}`);
    }
  }

  {
    const { status, data } = await request('DELETE', '/api/detections?confirm=true');
    if (status === 200 && data && data.success === true) {
      pass('Detection clear: DELETE /api/detections?confirm=true → 200');
    } else {
      fail('Detection clear: DELETE /api/detections?confirm=true → 200',
        `status=${status}, success=${data && data.success}`);
    }
  }

  // ── 7. Vehicle CRUD cycle ─────────────────────────────────────────────────
  let vehicleId = null;
  const TEST_PLATE = 'AB 54321';

  // Clean up any leftover vehicle from a prior run.
  {
    const { data: lookupData } = await request('GET', `/api/vehicles/plate/${encodeURIComponent(TEST_PLATE)}`);
    if (lookupData && lookupData.data && lookupData.data.id) {
      await request('DELETE', `/api/vehicles/${lookupData.data.id}`, { confirm: true });
    }
  }

  {
    const { status, data } = await request('POST', '/api/vehicles', {
      plate_number: TEST_PLATE,
      owner_name: 'Yohannes Tesfaye',
      vehicle_type: 'Car',
    });
    if (status === 201 && data && data.success === true && data.id) {
      vehicleId = data.id;
      pass('Vehicle CRUD: POST /api/vehicles → 201');
    } else {
      fail('Vehicle CRUD: POST /api/vehicles → 201',
        `status=${status}, data=${JSON.stringify(data)}`);
    }
  }

  // Duplicate plate
  {
    const { status, data } = await request('POST', '/api/vehicles', {
      plate_number: TEST_PLATE,
      owner_name: 'Another Owner',
    });
    if (status === 409 && data && data.error && data.error.code === 'DUPLICATE_PLATE') {
      pass('Vehicle CRUD: POST duplicate plate → 409, code DUPLICATE_PLATE');
    } else {
      fail('Vehicle CRUD: POST duplicate plate → 409, code DUPLICATE_PLATE',
        `status=${status}, code=${data && data.error && data.error.code}`);
    }
  }

  // Lookup by plate
  {
    const { status, data } = await request('GET', `/api/vehicles/plate/${encodeURIComponent(TEST_PLATE)}`);
    if (status === 200 && data && data.data && data.data.owner_name === 'Yohannes Tesfaye') {
      pass('Vehicle CRUD: GET /api/vehicles/plate/:plate → 200, owner_name matches');
    } else {
      fail('Vehicle CRUD: GET /api/vehicles/plate/:plate → 200, owner_name matches',
        `status=${status}, owner=${data && data.data && data.data.owner_name}`);
    }
  }

  // List vehicles
  {
    const { status, data } = await request('GET', '/api/vehicles');
    if (status === 200 && data && Array.isArray(data.data && data.data.records)) {
      pass('Vehicle CRUD: GET /api/vehicles → 200, records is array');
    } else {
      fail('Vehicle CRUD: GET /api/vehicles → 200, records is array',
        `status=${status}`);
    }
  }

  // Get single vehicle
  if (vehicleId !== null) {
    const { status, data } = await request('GET', `/api/vehicles/${vehicleId}`);
    if (status === 200 && data && data.data) {
      pass('Vehicle CRUD: GET /api/vehicles/:id → 200');
    } else {
      fail('Vehicle CRUD: GET /api/vehicles/:id → 200',
        `status=${status}`);
    }
  } else {
    fail('Vehicle CRUD: GET /api/vehicles/:id → 200', 'skipped — no vehicle id');
  }

  // Update vehicle
  if (vehicleId !== null) {
    const { status, data } = await request('PUT', `/api/vehicles/${vehicleId}`, {
      owner_name: 'Updated Owner',
      vehicle_type: 'Truck',
    });
    if (status === 200 && data && data.success === true) {
      pass('Vehicle CRUD: PUT /api/vehicles/:id → 200');
    } else {
      fail('Vehicle CRUD: PUT /api/vehicles/:id → 200',
        `status=${status}, success=${data && data.success}`);
    }
  } else {
    fail('Vehicle CRUD: PUT /api/vehicles/:id → 200', 'skipped');
  }

  // Delete without confirm → 400
  if (vehicleId !== null) {
    const { status } = await request('DELETE', `/api/vehicles/${vehicleId}`);
    if (status === 400) {
      pass('Vehicle CRUD: DELETE /api/vehicles/:id (no confirm) → 400');
    } else {
      fail('Vehicle CRUD: DELETE /api/vehicles/:id (no confirm) → 400',
        `status=${status}`);
    }
  } else {
    fail('Vehicle CRUD: DELETE /api/vehicles/:id (no confirm) → 400', 'skipped');
  }

  // Delete with confirm → 200
  if (vehicleId !== null) {
    const { status } = await request('DELETE', `/api/vehicles/${vehicleId}`, { confirm: true });
    if (status === 200) {
      pass('Vehicle CRUD: DELETE /api/vehicles/:id { confirm: true } → 200');
    } else {
      fail('Vehicle CRUD: DELETE /api/vehicles/:id { confirm: true } → 200',
        `status=${status}`);
    }

    // 404 after delete
    const { status: status2 } = await request('GET', `/api/vehicles/${vehicleId}`);
    if (status2 === 404) {
      pass('Vehicle CRUD: GET /api/vehicles/:id after delete → 404');
    } else {
      fail('Vehicle CRUD: GET /api/vehicles/:id after delete → 404',
        `status=${status2}`);
    }
  } else {
    fail('Vehicle CRUD: DELETE /api/vehicles/:id { confirm: true } → 200', 'skipped');
    fail('Vehicle CRUD: GET /api/vehicles/:id after delete → 404', 'skipped');
  }

  // ── 8. Vehicle plate validation ───────────────────────────────────────────
  {
    const { status, data } = await request('POST', '/api/vehicles', {
      plate_number: 'invalid',
      owner_name: 'Test',
    });
    if (status === 400 && data && data.error && data.error.code === 'VALIDATION_ERROR') {
      pass('Vehicle validation: POST with invalid plate → 400, code VALIDATION_ERROR');
    } else {
      fail('Vehicle validation: POST with invalid plate → 400, code VALIDATION_ERROR',
        `status=${status}, code=${data && data.error && data.error.code}`);
    }
  }

  {
    const { status } = await request('POST', '/api/vehicles', {
      plate_number: 'aa 12345',   // lowercase — not valid
      owner_name: 'Test',
    });
    if (status === 400) {
      pass('Vehicle validation: POST with lowercase plate → 400');
    } else {
      fail('Vehicle validation: POST with lowercase plate → 400',
        `status=${status}`);
    }
  }

  // ── 9. Duplicate plate (re-create after delete) ───────────────────────────
  {
    // Create a vehicle, then try to create another with the same plate.
    const PLATE2 = 'CD 99999';
    // Clean up first.
    const { data: existing } = await request('GET', `/api/vehicles/plate/${encodeURIComponent(PLATE2)}`);
    if (existing && existing.data && existing.data.id) {
      await request('DELETE', `/api/vehicles/${existing.data.id}`, { confirm: true });
    }

    const { status: s1, data: d1 } = await request('POST', '/api/vehicles', {
      plate_number: PLATE2,
      owner_name: 'First Owner',
    });
    if (s1 !== 201) {
      fail('Duplicate plate (after re-create): POST first vehicle → 201',
        `status=${s1}, data=${JSON.stringify(d1)}`);
    } else {
      const { status: s2, data: d2 } = await request('POST', '/api/vehicles', {
        plate_number: PLATE2,
        owner_name: 'Second Owner',
      });
      if (s2 === 409 && d2 && d2.error && d2.error.code === 'DUPLICATE_PLATE') {
        pass('Duplicate plate (after re-create): POST same plate → 409, code DUPLICATE_PLATE');
      } else {
        fail('Duplicate plate (after re-create): POST same plate → 409, code DUPLICATE_PLATE',
          `status=${s2}, code=${d2 && d2.error && d2.error.code}`);
      }
      // Clean up.
      if (d1 && d1.id) {
        await request('DELETE', `/api/vehicles/${d1.id}`, { confirm: true });
      }
    }
  }

  // ── Summary ───────────────────────────────────────────────────────────────
  const total = passed + failed;
  console.log(`\nResults: ${passed}/${total} PASS`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error('Fatal error running tests:', err.message);
  process.exit(1);
});
