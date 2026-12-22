// Справочники для начального наполнения базы.

/** Виды активности: MET для легкой / средней / высокой интенсивности (Compendium of Physical Activities). */
export const ACTIVITY_TYPES = [
  { id: "walking", name: "Ходьба", met: [2.8, 3.5, 5.0] },
  { id: "running", name: "Бег", met: [8.0, 9.8, 11.5] },
  { id: "cycling", name: "Велосипед", met: [4.0, 6.8, 10.0] },
  { id: "swimming", name: "Плавание", met: [5.8, 8.3, 10.0] },
  { id: "strength", name: "Силовая тренировка", met: [3.5, 5.0, 6.0] },
  { id: "hiit", name: "Интервальная тренировка", met: [6.0, 8.0, 10.0] },
  { id: "yoga", name: "Йога и растяжка", met: [2.3, 3.0, 4.0] },
  { id: "dancing", name: "Танцы", met: [3.0, 5.0, 7.3] },
  { id: "football", name: "Футбол", met: [6.0, 7.0, 10.0] },
  { id: "skiing", name: "Беговые лыжи", met: [6.8, 9.0, 12.5] },
  { id: "housework", name: "Уборка дома", met: [2.5, 3.3, 4.0] },
] as const;

/**
 * Базовые продукты, которых нет в USDA FoodData Central или которые там заметно отличаются
 * (творог, кефир, ряженка, российские колбасы, блюда русской кухни). КБЖУ на 100 г — справочные
 * значения российских таблиц химического состава; остальной справочник — base-products-usda.json.
 */
export interface BaseProduct {
  name: string;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  pieceWeightG?: number;
}

export const RUSSIAN_PRODUCTS: BaseProduct[] = [
  { name: "Молоко 2,5 %", kcal: 52, protein: 2.8, fat: 2.5, carbs: 4.7 },
  { name: "Молоко 3,2 %", kcal: 59, protein: 2.9, fat: 3.2, carbs: 4.7 },
  { name: "Кефир 1 %", kcal: 40, protein: 2.8, fat: 1.0, carbs: 4.0 },
  { name: "Кефир 2,5 %", kcal: 51, protein: 2.9, fat: 2.5, carbs: 4.0 },
  { name: "Кефир 3,2 %", kcal: 56, protein: 2.9, fat: 3.2, carbs: 4.0 },
  { name: "Ряженка 4 %", kcal: 67, protein: 2.8, fat: 4.0, carbs: 4.2 },
  { name: "Простокваша 2,5 %", kcal: 53, protein: 2.9, fat: 2.5, carbs: 4.1 },
  { name: "Творог 0 % (обезжиренный)", kcal: 71, protein: 16.5, fat: 0.6, carbs: 1.3 },
  { name: "Творог 2 %", kcal: 103, protein: 18.0, fat: 2.0, carbs: 3.3 },
  { name: "Творог 5 %", kcal: 121, protein: 17.2, fat: 5.0, carbs: 1.8 },
  { name: "Творог 9 %", kcal: 159, protein: 16.7, fat: 9.0, carbs: 2.0 },
  { name: "Творог 18 %", kcal: 232, protein: 14.0, fat: 18.0, carbs: 2.8 },
  { name: "Сырок творожный глазированный", kcal: 407, protein: 8.5, fat: 27.8, carbs: 32.0, pieceWeightG: 45 },
  { name: "Сметана 15 %", kcal: 158, protein: 2.6, fat: 15.0, carbs: 3.0 },
  { name: "Масло сливочное 82,5 %", kcal: 748, protein: 0.5, fat: 82.5, carbs: 0.8 },
  { name: "Масло сливочное 72,5 %", kcal: 661, protein: 0.8, fat: 72.5, carbs: 1.3 },
  { name: "Масло подсолнечное нерафинированное", kcal: 899, protein: 0, fat: 99.9, carbs: 0 },
  { name: "Сыр российский", kcal: 364, protein: 24.1, fat: 29.5, carbs: 0.3 },
  { name: "Сыр адыгейский", kcal: 240, protein: 18.5, fat: 14.0, carbs: 1.5 },
  { name: "Брынза", kcal: 260, protein: 17.9, fat: 20.1, carbs: 0 },
  { name: "Сулугуни", kcal: 290, protein: 20.0, fat: 24.0, carbs: 0 },
  { name: "Хлеб ржаной", kcal: 174, protein: 6.6, fat: 1.2, carbs: 33.4, pieceWeightG: 30 },
  { name: "Хлеб бородинский", kcal: 208, protein: 6.8, fat: 1.3, carbs: 40.7, pieceWeightG: 30 },
  { name: "Батон нарезной", kcal: 264, protein: 7.5, fat: 2.9, carbs: 51.4, pieceWeightG: 30 },
  { name: "Сушки", kcal: 339, protein: 11.0, fat: 1.3, carbs: 70.0, pieceWeightG: 10 },
  { name: "Пельмени (замороженные)", kcal: 275, protein: 11.9, fat: 12.4, carbs: 29.0 },
  { name: "Вареники с картофелем", kcal: 148, protein: 4.4, fat: 1.6, carbs: 29.6 },
  { name: "Сырники", kcal: 220, protein: 15.0, fat: 10.0, carbs: 18.0, pieceWeightG: 60 },
  { name: "Сосиски молочные", kcal: 266, protein: 11.0, fat: 23.9, carbs: 1.6, pieceWeightG: 45 },
  { name: "Сардельки", kcal: 215, protein: 11.0, fat: 18.4, carbs: 1.5, pieceWeightG: 90 },
  { name: "Колбаса вареная докторская", kcal: 257, protein: 12.8, fat: 22.2, carbs: 1.5 },
  { name: "Колбаса вареная любительская", kcal: 301, protein: 12.2, fat: 28.0, carbs: 0 },
  { name: "Сельдь соленая", kcal: 217, protein: 19.8, fat: 15.4, carbs: 0 },
  { name: "Борщ", kcal: 49, protein: 1.1, fat: 2.2, carbs: 6.7 },
  { name: "Щи из свежей капусты", kcal: 31, protein: 0.8, fat: 2.0, carbs: 2.4 },
  { name: "Солянка мясная", kcal: 69, protein: 4.5, fat: 4.4, carbs: 2.9 },
  { name: "Окрошка на кефире", kcal: 52, protein: 2.8, fat: 2.5, carbs: 4.6 },
  { name: "Салат оливье", kcal: 198, protein: 5.5, fat: 16.5, carbs: 7.0 },
  { name: "Винегрет", kcal: 76, protein: 1.6, fat: 4.6, carbs: 7.8 },
  { name: "Плов со свининой", kcal: 191, protein: 7.6, fat: 10.2, carbs: 17.5 },
  { name: "Голубцы", kcal: 97, protein: 5.8, fat: 5.6, carbs: 6.5 },
  { name: "Икра кабачковая", kcal: 97, protein: 1.2, fat: 7.0, carbs: 7.4 },
  { name: "Квас", kcal: 27, protein: 0.2, fat: 0, carbs: 5.2 },
  { name: "Морс клюквенный", kcal: 41, protein: 0.1, fat: 0, carbs: 10.7 },
  { name: "Компот из сухофруктов", kcal: 60, protein: 0.8, fat: 0, carbs: 14.2 },
  { name: "Кисель", kcal: 53, protein: 0, fat: 0, carbs: 13.5 },
  { name: "Халва подсолнечная", kcal: 516, protein: 11.6, fat: 29.7, carbs: 54.0 },
  { name: "Зефир", kcal: 304, protein: 0.8, fat: 0, carbs: 78.3, pieceWeightG: 35 },
  { name: "Пастила", kcal: 310, protein: 0.5, fat: 0, carbs: 80.4 },
  { name: "Мармелад фруктовый", kcal: 321, protein: 0.1, fat: 0.1, carbs: 79.4 },
];
