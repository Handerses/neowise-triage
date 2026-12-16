import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { server } from "./server.mjs";

let url;
before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = "http://127.0.0.1:" + server.address().port + "/api/triage";
});
after(() => new Promise(resolve => server.close(resolve)));

async function post(body, expectedCode) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
  assert.equal(response.status, expectedCode);
  return response.json();
}

test("Пустой, битый JSON и некорректное поле text дают 400", async () => {
  const invalidFields = ["", " \n\t ", null, 42, true, [], {}];
  const bodies = ["", "{", "null", "{}", ...invalidFields.map(text => JSON.stringify({ text }))];
  for (const body of bodies) {
    assert.deepEqual(await post(body, 400), { status: "invalid_input" }, body);
  }
});

for (const [text, topic] of [
  ["Как оформить доставку?", "delivery"],
  ["  Какая стоимость подписки?  ", "pricing"],
  ["Как сменить адрес почты?", "other"],
]) {
  test("Готовый ответ для темы " + topic, async () => {
    assert.deepEqual(await post(JSON.stringify({ text }), 200), {
      status: "ready", topic, draft: "Спасибо за обращение. Уточним детали заявки.",
    });
  });
}

for (const marker of ["[error]", "[bad-json]", "[bad-topic]", "[empty-draft]", "[timeout]"]) {
  test(marker + " → ручной разбор без темы и черновика", async () => {
    const body = JSON.stringify({ text: "Уточните цену " + marker });
    const start = performance.now();
    const result = await post(body, 200);
    const elapsed = performance.now() - start;
    assert.deepEqual(result, { status: "manual_review", topic: null, draft: null });
    if (marker === "[timeout]") {
      // Допуск на локальный HTTP и планировщик. Без отмены имитатор ждёт 1200 мс.
      assert.ok(elapsed >= 250 && elapsed < 600, "Время ответа при таймауте: " + elapsed + " мс");
    }
  });
}
