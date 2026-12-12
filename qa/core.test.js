// Testes de unidade das regras da garagem. Uso: node --test qa/
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../web/garage-core.js');

// CSV fictício no mesmo layout de exportação (##Vehicle / ##Refuelling). Nada nele é dado real.
const CSV = require('fs').readFileSync(require('path').join(__dirname, 'fixtures/exportacao-exemplo.csv'), 'utf8');

test('número em formato brasileiro e internacional', () => {
  assert.equal(G.num('6,49'), 6.49); assert.equal(G.num('1.234,56'), 1234.56); assert.equal(G.num('1,234.56'), 1234.56);
  assert.equal(G.num('R$ 31,48'), 31.48); assert.equal(G.num(''), null); assert.equal(G.num('abc'), null);
});

test('preço × volume = total preenche o terceiro valor', () => {
  assert.equal(G.fillTriple({ price: '6,49', liters: '', total: '31,48' }).liters, 4.851);
  assert.equal(G.fillTriple({ price: '6,49', liters: '4,85', total: '' }).total, 31.48);
  assert.equal(G.fillTriple({ price: '', liters: '5', total: '30' }).price, 6);
});

test('lê o CSV: moto, abastecimentos e combustível duplo', () => {
  const { vehicle, fuels } = G.parseVehicleCsv(CSV);
  assert.equal(vehicle.model, 'Moto Teste 650'); assert.equal(vehicle.tank_liters, 13.7);
  assert.equal(fuels.length, 9);
  assert.equal(fuels[0].payment, 'pix'); assert.equal(fuels[5].full_tank, false);
  const dual = fuels[8];
  assert.equal(dual.liters, 10); assert.equal(dual.total, 62.5); assert.equal(dual.parts.length, 2); assert.equal(dual.parts[1].fuel, 'gasoline_premium');
  assert.ok(fuels.every(f => f.external_ref.startsWith('csv:')));
});

test('consumo cheio a cheio soma parciais e o primeiro só abre trecho', () => {
  const { fuels } = G.parseVehicleCsv(CSV);
  const segs = G.segments(fuels.map((f, i) => ({ ...f, id: 'e' + i })));
  assert.equal(segs.length, 7);
  assert.equal(segs[0].km_per_liter, 23);
  const partial = segs.find(s => s.closing_id === 'e6');
  assert.equal(partial.distance, 460); assert.equal(partial.liters, 10); assert.equal(partial.km_per_liter, 46);
});

test('validação aponta os erros de digitação com sugestão e não bloqueia', () => {
  const { vehicle, fuels } = G.parseVehicleCsv(CSV);
  const all = G.validateAll(fuels.map((f, i) => ({ ...f, id: 'e' + i })), vehicle);
  const codes = i => all[i].flags.map(f => f.code);
  assert.ok(codes(3).includes('volume_over_tank'));
  assert.deepEqual(all[3].flags.find(f => f.code === 'volume_over_tank').suggestion.total, 20);
  assert.ok(codes(4).includes('price_out_of_range'));
  assert.equal(all[4].flags.find(f => f.code === 'price_out_of_range').suggestion.price, 5.99);
  assert.ok(codes(7).includes('consumption_too_high'));
  assert.ok(all[0].flags.length === 0 && all[1].flags.length === 0);
});

test('odômetro voltando para trás é erro', () => {
  const hist = [{ id: 'a', occurred_at: '2024-01-01T08:00', odometer: 5000 }];
  const f = G.validateGeneric({ occurred_at: '2024-02-01T08:00', odometer: 500 }, hist);
  assert.equal(f[0].code, 'odometer_backwards');
});

test('registros com erro ficam fora dos totais e do consumo', () => {
  const { vehicle, fuels } = G.parseVehicleCsv(CSV);
  const all = G.validateAll(fuels.map((f, i) => ({ ...f, id: 'e' + i })), vehicle);
  const entries = all.map(f => ({ id: f.id, kind: 'fuel', occurred_at: f.occurred_at, odometer: f.odometer, total_amount: f.total, discount_amount: 0, flags: f.flags }));
  const s = G.stats(entries, G.segments(all));
  assert.equal(s.errors, 2);
  assert.equal(s.total, 60 + 60 + 61 + 30 + 30 + 60 + 62.5);
  assert.equal(s.distance, 2230);
});

test('lembrete por km e por data, e próxima ocorrência', () => {
  const r = { due_odometer: 10000, due_date: '2026-12-10', notify_before_km: 300, notify_before_days: 7 };
  assert.equal(G.reminderStatus(r, 9800, new Date('2026-11-01T12:00')).state, 'soon');
  assert.equal(G.reminderStatus(r, 10100, new Date('2026-11-01T12:00')).state, 'due');
  assert.equal(G.reminderStatus(r, 5000, new Date('2026-12-11T12:00')).state, 'due');
  assert.equal(G.reminderStatus(r, 5000, new Date('2026-11-01T12:00')).state, 'ok');
  const n = G.nextDue({ every_km: 500, every_days: 30 }, 12000, '2026-12-01T10:00:00Z');
  assert.equal(n.due_odometer, 12500); assert.equal(n.due_date, '2026-12-31');
});

test('teto do gráfico corta barra fora da curva', () => {
  assert.equal(G.chartCap([100, 120, 90, 2000]), 330);
  assert.equal(G.chartCap([100, 120, 90]), 120);
});

test('exportação CSV escapa vírgulas e aspas', () => {
  const csv = G.toCsv([{ data: '2024-01-01', tipo: 'despesa', observacao: 'disse "oi", tchau' }]);
  assert.ok(csv.split('\n')[1].includes('"disse ""oi"", tchau"'));
});

test('rolê: distância, tempo em movimento, paradas e filtro de ruído', () => {
  const t0 = Date.parse('2026-12-01T08:00:00Z');
  const at = s => new Date(t0 + s * 1000).toISOString();
  // ~1,11 km por 0,01° de latitude; 60 km/h = 1 km por minuto
  const pts = [
    { lat: -23.00, lng: -46.00, recorded_at: at(0) },
    { lat: -23.01, lng: -46.00, recorded_at: at(66) },
    { lat: -23.02, lng: -46.00, recorded_at: at(132) },
    { lat: -23.02, lng: -46.00, recorded_at: at(300) },   // parado 2m48s
    { lat: -23.03, lng: -46.00, recorded_at: at(366) }
  ];
  const s = G.trackStats(pts);
  assert.ok(Math.abs(s.distance_km - 3.34) < 0.02, 'distância ' + s.distance_km);
  assert.equal(s.stops, 1); assert.equal(s.duration_s, 366); assert.equal(s.moving_s, 198);
  assert.ok(s.avg_kmh > 55 && s.avg_kmh < 65);
  assert.equal(G.acceptPoint(pts[0], { lat: -23.0, lng: -46.0, recorded_at: at(5), accuracy: 120 }), false, 'imprecisa');
  assert.equal(G.acceptPoint(pts[0], { lat: -23.00002, lng: -46.0, recorded_at: at(5) }), false, 'tremida');
  assert.equal(G.acceptPoint(pts[0], { lat: -24.0, lng: -46.0, recorded_at: at(5) }), false, 'salto');
  assert.equal(G.acceptPoint(pts[0], pts[1]), true);
  assert.ok(G.trackPath(pts).startsWith('M'));
  assert.equal(G.duration(3720), '1h02');
});
