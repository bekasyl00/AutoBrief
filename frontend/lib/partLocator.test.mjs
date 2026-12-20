import { test } from "node:test";
import assert from "node:assert/strict";
import { locatePartsFromText } from "./partLocator.ts";

test("locates turbocharger and boost pipes on power loss + turbine quote", () => {
  const res = locatePartsFromText("Периодически пропадает тяга, СТО предложило заменить турбину.");
  assert.equal(res.confidence, "exact");
  assert.equal(res.primary, "turbo");
  assert.ok(res.related.includes("boost_pipes"));
  assert.ok(!res.related.includes("steering_rack"));
});

test("uses directional cues for front-right suspension knock", () => {
  const res = locatePartsFromText("Стучит подвеска спереди справа на кочках");
  assert.equal(res.confidence, "exact");
  assert.equal(res.primary, "suspension_fr");
  assert.ok(res.related.includes("steering_rack"));
});

test("locates rear-left brake rotor on braking squeak", () => {
  const res = locatePartsFromText("Скрипят тормоза сзади слева при торможении");
  assert.equal(res.confidence, "exact");
  assert.equal(res.primary, "rotor_rl");
});

test("locates granular motor components (head gasket, coils, timing chain, belt, pump, injectors, EGR, O2)", () => {
  assert.equal(locatePartsFromText("Пробило прокладку ГБЦ, белый дым и эмульсия").primary, "head_gasket");
  assert.equal(locatePartsFromText("Двигатель троит, пропуски зажигания P0302").primary, "ignition_coils");
  assert.equal(locatePartsFromText("Лязг цепи ГРМ на холодном запуске").primary, "timing_chain");
  assert.equal(locatePartsFromText("Свистит приводной ремень на холодную").primary, "serpentine_belt");
  assert.equal(locatePartsFromText("Течёт клапанная крышка, масло в свечных колодцах").primary, "valve_cover");
  assert.equal(locatePartsFromText("Течёт водяная помпа охлаждения").primary, "water_pump");
  assert.equal(locatePartsFromText("Заклинил термостат, мотор долго греется").primary, "thermostat");
  assert.equal(locatePartsFromText("Льют форсунки и падает давление ТНВД").primary, "fuel_rail");
  assert.equal(locatePartsFromText("Ошибка клапана EGR P0401").primary, "egr_valve");
  assert.equal(locatePartsFromText("Ошибка лямбда-зонда P0135").primary, "o2_sensor");
  assert.equal(locatePartsFromText("Слетел патрубок наддува при разгоне").primary, "boost_pipes");
  assert.equal(locatePartsFromText("Щёлкает стартер, но мотор не крутит").primary, "starter");
  assert.equal(locatePartsFromText("Горит лампа ABS и ESP на приборке").primary, "abs_module");
  assert.equal(locatePartsFromText("Гудит задний редуктор на скорости").primary, "rear_diff");
  assert.equal(locatePartsFromText("Буксует сцепление и стучит маховик").primary, "clutch_flywheel");
});

test("locates transmission, radiator, catalyst, and Kazakh symptoms", () => {
  assert.equal(locatePartsFromText("Пинается коробка АКПП при переключении").primary, "transmission");
  assert.equal(locatePartsFromText("Перегревается мотор, уходит антифриз").primary, "radiator");
  assert.equal(locatePartsFromText("Ошибка P0420 по катализатору").primary, "catalyst");
  assert.equal(locatePartsFromText("Тарту күші анда-санда жоғалады, турбина").primary, "turbo");
  assert.equal(locatePartsFromText("Тежеу кезінде ақау бар").primary, "rotor_fl");
});

test("falls back to nearby approximate zone for vague descriptions", () => {
  const res = locatePartsFromText("Что-то странно шумит справа на скорости");
  assert.equal(res.confidence, "nearby");
  assert.equal(res.primary, "suspension_fr");
});

test("returns none on empty or unrelated short text", () => {
  assert.equal(locatePartsFromText("").confidence, "none");
  assert.equal(locatePartsFromText("Привет").primary, null);
});

test("distinguishes tyres, calipers, and avoids false right-side match on неисправность", () => {
  assert.equal(locatePartsFromText("Прокол шины сзади справа").primary, "tyre_rr");
  assert.equal(locatePartsFromText("Заклинили тормоза спереди слева").primary, "caliper_fl");
  assert.equal(locatePartsFromText("Неисправность подвески").primary, "suspension_fl");
});

test("locates Hybrid and EV powertrain components accurately", () => {
  assert.equal(locatePartsFromText("Упал запас хода, деградация тяговой батареи", "ev").primary, "hv_battery");
  assert.equal(locatePartsFromText("Check Hybrid System P0A80, просели ячейки батареи", "hybrid").primary, "hybrid_battery");
  assert.equal(locatePartsFromText("Ошибка инвертора P0A94, пропала рекуперация", "hybrid").primary, "inverter");
  assert.equal(locatePartsFromText("Не заряжается от Type 2, ошибка OBC", "ev").primary, "onboard_charger");
  assert.equal(locatePartsFromText("Плохо греет тепловой насос зимой", "ev").primary, "heat_pump");
  assert.equal(locatePartsFromText("Гудит задний электромотор при разгоне", "ev").primary, "electric_motor_rear");
  assert.equal(locatePartsFromText("Шумит мотор при разгоне", "ev").primary, "electric_motor_front");
  assert.equal(locatePartsFromText("Гул на скорости, ступичный подшипник").primary, "wheel_bearings");
  assert.equal(locatePartsFromText("Горит лампа Airbag SRS на приборке").primary, "airbag_srs");
  assert.equal(locatePartsFromText("Ошибка радара ADAS и адаптивного круиза").primary, "adas_radar");
  assert.equal(locatePartsFromText("Рывки муфты Haldex / раздатки AWD", "ice").primary, "transfer_case");
  assert.equal(locatePartsFromText("Печка дует холодным воздухом зимой").primary, "heater_core");
  assert.equal(locatePartsFromText("Свистит моторчик печки, сгорел резистор ёжик").primary, "blower_motor");
  assert.equal(locatePartsFromText("Запах сырости из испарителя кондиционера").primary, "ac_evaporator");
  assert.equal(locatePartsFromText("Перегорел предохранитель в подкапотном блоке").primary, "fuse_box");
  assert.equal(locatePartsFromText("Глючит блок комфорта BCM, центральный замок").primary, "bcm_module");
  assert.equal(locatePartsFromText("Короткое замыкание проводки, перетёрлась коса").primary, "wiring_harness");
});
