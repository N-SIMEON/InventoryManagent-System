// The names in the "Product name" list. Change them to fit your business.
export const COMMON_PRODUCTS = [
  { group: "Drinks", names: ["Cola", "Orange juice", "Mineral water", "Milk", "Tea", "Coffee", "Beer", "Energy drink"] },
  { group: "Food", names: ["Rice", "Beans", "Maize flour", "Wheat flour", "Sugar", "Salt", "Cooking oil", "Pasta", "Bread", "Biscuits", "Eggs", "Tomato paste"] },
  { group: "Cleaning and hygiene", names: ["Bar soap", "Washing powder", "Dish soap", "Bleach", "Toilet paper", "Toothpaste", "Shampoo", "Sanitary pads"] },
  { group: "Office and school", names: ["Notebook", "Pen", "Pencil", "A4 paper", "Printer ink", "Stapler"] },
  { group: "Electronics", names: ["Phone charger", "Earphones", "USB cable", "Power bank", "Battery", "Light bulb"] },
];

export const COMMON_NAMES = COMMON_PRODUCTS.flatMap((g) => g.names);