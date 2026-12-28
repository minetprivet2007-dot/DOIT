// Одинаковые пределы в Mini App и на сервере. Никаких ключей.
export const statuses = ['Новый', 'В работе', 'Выполнен', 'Отменён']
export const tonesBiz = ['Дружелюбный', 'Деловой', 'Краткий']
export const packages = ['START — 15 000 ₽', 'SMART — 25 000 ₽', 'BUSINESS — 45 000 ₽', 'Пока не знаю']
const str = (v, n, min = 0) =>
  typeof v === 'string' && v.trim().length >= min && v.length <= n && !v.includes('\0')
const exact = (v, keys) =>
  !!v &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  Object.keys(v).sort().join(' ') === keys.split(' ').sort().join(' ')
export const validId = (s) => typeof s === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(s)
export const priceOK = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 10000000000
export function validLead(l) {
  return (
    exact(l, 'id name contact tariff task consent') &&
    validId(l.id) &&
    str(l.name, 80, 1) &&
    str(l.contact, 120, 4) &&
    packages.includes(l.tariff) &&
    str(l.task, 3000, 3) &&
    l.consent === true
  )
}
function list(a, limit, check) {
  return (
    Array.isArray(a) &&
    a.length <= limit &&
    new Set(a.map((v) => v?.id)).size === a.length &&
    a.every((v) => validId(v?.id) && check(v))
  )
}
function itemOK(i) {
  return (
    exact(i, 'id name category description cents available photo') &&
    str(i.name, 100, 1) &&
    str(i.category, 60) &&
    str(i.description, 700) &&
    priceOK(i.cents) &&
    typeof i.available === 'boolean' &&
    (i.photo === '' ||
      (str(i.photo, 90000) && /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(i.photo)))
  )
}
function orderOK(o) {
  return (
    exact(o, 'id item title cents quantity customer status time') &&
    validId(o.item) &&
    str(o.title, 100, 1) &&
    priceOK(o.cents) &&
    Number.isInteger(o.quantity) &&
    o.quantity >= 1 &&
    o.quantity <= 999 &&
    str(o.customer, 100, 1) &&
    statuses.includes(o.status) &&
    Number.isSafeInteger(o.time) &&
    o.time > 0 &&
    o.time < 8640000000000000
  )
}
export function validProjects(value) {
  return (
    list(
      value,
      20,
      (p) =>
        exact(p, 'id name welcome tone items orders') &&
        str(p.name, 70, 1) &&
        str(p.welcome, 400) &&
        tonesBiz.includes(p.tone) &&
        list(p.items, 200, itemOK) &&
        list(p.orders, 400, orderOK),
    ) && new TextEncoder().encode(JSON.stringify(value)).length <= 1500000
  )
}
