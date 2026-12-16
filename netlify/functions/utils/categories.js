/**
 * Categories, shared by the SMS reader, the edit sheet and the filters.
 */

export const CATEGORIES = [
  'Groceries',
  'Dining & Food',
  'Shopping',
  'Transport & Fuel',
  'Utilities & Bills',
  'Mobile & Internet',
  'Rent & Housing',
  'Health & Fitness',
  'Education',
  'Subscriptions & Software',
  'Travel',
  'Cash & ATM',
  'Fees & Banking',
  'Income & Salary',
  'Transfers & Repayments',
  'General'
];

/**
 * Keywords (regular-expression fragments, matched as whole words, any case)
 * that suggest a category from a merchant name or remark. When several match,
 * the longest keyword wins, so "oil store" (fuel) beats "store" (groceries).
 */
export const CATEGORY_KEYWORDS = [
  { category: 'Cash & ATM', words: ['atm', 'cash withdrawal', 'cwd'] },
  { category: 'Fees & Banking', words: ['service charge', 'sms charge', 'annual fee', 'renewal fee', 'card fee', 'atm fee', 'bank fee', 'commission', 'penalty', 'interest charge', 'cic charge', 'msmart ann\\w*', 'charges?', 'withholding tax', 'tds', 'tax'] },
  { category: 'Mobile & Internet', words: ['ntc', 'nepal telecom', 'ncell', 'smart telecom', 'worldlink', 'wlink', 'vianet', 'subisu', 'classic tech', 'dishhome', 'dish home', 'internet', 'broadband', 'wi-?fi', 'data pack', 'top-?up', 'top up', 'recharge', 'sim card'] },
  { category: 'Utilities & Bills', words: ['nea', 'electricity', 'bijuli', 'khanepani', 'kukl', 'water bill', 'water supply', 'landline', 'lpg', 'gas cylinder', 'cylinder', 'bill payment', 'utility'] },
  { category: 'Rent & Housing', words: ['rent', 'house rent', 'room rent', 'kotha bhada', 'bhada', 'landlord', 'apartment'] },
  { category: 'Groceries', words: ['bhatbhateni', 'bhat-bhateni', 'big mart', 'bigmart', 'salesberry', 'saleways', 'mart', 'supermarket', 'super market', 'grocery', 'groceries', 'kirana', 'pasal', 'store', 'neighbourhood store', 'departmental store', 'vegetables?', 'tarkari', 'fruits?', 'dairy', 'milk', 'meat', 'masu'] },
  { category: 'Dining & Food', words: ['foodmandu', 'pathao food', 'bhojdeals', 'restaurants?', 'restro', 'resto', 'cafe', 'caf[eé]s?', 'coffee', 'java', 'beans', 'brew\\w*', 'bakery', 'bakers?', 'cakes?', 'momos?', 'pizza\\w*', 'burgers?', 'kfc', 'biryani', 'sekuwa', 'bbq', 'naan', 'roti', 'chiya', 'tea house', 'canteen', 'food', 'foid', 'lunch', 'dinner', 'breakfast', 'snacks?', 'juice', 'drinks?', 'bar', 'pub', 'kitchen', 'khaja', 'bhojanalaya', 'sweets?', 'mithai', 'pan bhandar', 'chowmein', 'thakali', 'dhaba', 'eatery', 'hotel and restaurant'] },
  { category: 'Subscriptions & Software', words: ['netflix', 'spotify\\w*', 'youtube', 'google', 'apple\\.com', 'icloud', 'chatgpt', 'openai', 'anthropic', 'claude\\.ai', 'canva', 'adobe', 'prime video', 'disney', 'skillshare', 'domestika', 'udemy', 'coursera', 'microsoft', 'github', 'notion', 'figma', 'linkedin', 'subscription'] },
  { category: 'Transport & Fuel', words: ['pathao', 'indrive', 'tootle', 'uber', 'yango', 'petrol', 'fuel', 'diesel', 'nepal oil', 'oil store', 'oil', 'petroleum', 'filling station', 'bus', 'taxi', 'sajha', 'parking', 'auto', 'automobiles?', 'motors?', 'servicing', 'workshop', 'garage', 'tyres?'] },
  { category: 'Shopping', words: ['daraz', 'sastodeal', 'hamrobazar', 'okdam', 'amazon', 'clothing', 'clothes', 'collections?', 'fashions?', 'apparel', 'boutique', 'pants', 'shirts?', 'coat', 'jackets?', 'shoes?', 'footwear', 'electronics?', 'mobile shop', 'redmi', 'samsung', 'iphone', 'laptop', 'hdd', 'keyboard', 'mouse', 'paints?', 'lights?', 'fridge', 'furniture', 'furnishing', 'hardware', 'traders?', 'trading', 'suppliers?', 'gifts?', 'cosmetics?', 'jewell?ery'] },
  { category: 'Health & Fitness', words: ['pharmacy', 'pharma\\w*', 'medical', 'medicos?', 'medicine', 'meds?', 'hospital', 'clinic', 'polyclinic', 'nursing home', 'dental', 'doctor', 'health', 'healthcare', 'eye ?care', 'netradham', 'chasma', 'optical', 'opticals', 'optics', 'pathology', 'diagnostic\\w*', 'lab', 'gym', 'fitness', 'yoga', 'futsal', 'football', 'sports?'] },
  { category: 'Education', words: ['school', 'college', 'tuition', 'university', 'exam fee', 'admission', 'books?', 'stationery', 'course', 'class fee', 'campus', 'academy', 'institute'] },
  { category: 'Travel', words: ['buddha air', 'yeti airlines', 'shree airlines', 'flights?', 'airlines?', 'hotel', 'resort', 'booking\\.com', 'agoda', 'trek\\w*', 'tours?', 'travels?', 'airport'] },
  { category: 'Income & Salary', words: ['salary', 'payroll', 'remittance', 'remit', 'cashback', 'interest', 'dividend', 'bonus'] },
  { category: 'Transfers & Repayments', words: ['wallet load', 'esewa load', 'khalti load', 'load fund', 'fund transfer', 'transfer', 'loan', 'emi', 'repayment', 'installment', 'instalment', 'credit card payment', 'cooperative', 'saving and credit', 'savings'] }
];
