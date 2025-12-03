let BookId = [1, 2, 3, 4, 5];
let BookTitle = [
  "Start with why",
  "But how do it know",
  "Clean Code",
  "Zero to One",
  `You don\'t know JS`,
];
let Author = [
  "Simon Sinek",
  "J. Clark Scott",
  "Robert Cecil Martin",
  "Peter Thiel",
  "Kyle Simpson",
];
let Price = [80.0, 59.9, 50.0, 45.0, 39.9];
let Quantity = [13, 22, 5, 12, 9];
const main = [BookId, BookTitle, Author, [Price, Quantity]];

// للحصول على معلومات حول كتاب معين حط رقمه تحت
let inter = 5;
let info = null;
// ==========================

let book = 2; // قم بكتابة اسم الكتاب او رقم او اسم مؤلفه
let buy = 5; // قم بكتابة عدد النسخ التي تريد شرائها
let cash = 1; // رصيد الشاري

let shop = null;

if (
  BookId.includes(inter) ||
  BookTitle.includes(inter) ||
  Author.includes(inter)
) {
  let index = BookId.indexOf(inter);
  info = inter;
  console.log(`ايدي الكتاب : ${info}`);
  console.log(`اسم الكتاب : ${BookTitle[index]}`);
  console.log(`اسم الكاتب : ${Author[index]}`);
  console.log(`سعر الكتاب : ${Price[index]}`);
  console.log(`عدد النسخ المتبقية : ${Quantity[index]}`);
  console.log(`=======================\n `);
} else {
  console.log("الكتاب غير موجود حالياً .");
}

if (
  BookId.includes(book) ||
  Author.includes(book) ||
  BookTitle.includes(book)
) {
  let index = BookId.indexOf(book);
  let qua = Quantity[index];

  if (buy > Quantity[index]) {
    console.log(` عذراً الكمية التي طلبتها غير متوفر يوجد حاليا ${qua} فقط .`);
  } else if (cash < Price[index]) {
    console.log(`المبلغ الذي في محفظتك لا يكفي لشراء الكتاب.
                رصيدك : ${cash}
                المبلغ المطلوب : ${Price[index]}`);
  } else if (buy <= Quantity[index]) {
    cashs = cash - Price[index];
    quaa = Quantity[index] - buy;
    console.log(` لقد قمت بشراء كتاب : ${BookTitle[index]}`);
    console.log(`الكمية المتبقية : ${quaa}`);
    console.log(` المبلغ المتبقي في محفظتك : ${cashs}`);
  } else if ((book != BookId, BookTitle, Author)) {
    console.log(` عذراً الكتاب المطلوب غير متوفر`);
  } else if (buy > Quantity.indexOf(book)) {
    console.log(`عذراً الكمية المطلوبة غير متوفرة`);
  }
}
