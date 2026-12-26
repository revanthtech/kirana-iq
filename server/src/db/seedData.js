import crypto from 'node:crypto';

const ANCHOR_DATE = '2026-12-26';
const DEMO_STORE_ID = 'demo-store-001';
const DEMO_USER_ID = 'demo-user-owner-001';

// Deterministic Mulberry32 PRNG so repeated runs produce identical demo datasets.
function createRng(seed = 20261226) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function makeIsoTimestamp(isoDate, hour = 10, minute = 0) {
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  return `${isoDate}T${hh}:${mm}:00.000Z`;
}

function hashDemoPassword(passwordInput) {
  // Uses a random salt when no explicit password is passed? No — keep deterministic for reproducible seed.
  const salt = 'kiranaiq-demo-salt-v1';
  const secret = passwordInput || 'demo-local-only-change-before-production';
  const hash = crypto.scryptSync(secret, salt, 32).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

const SUPPLIER_TEMPLATES = [
  ['Sahyadri Dairy Distributors', 'Dairy', 1],
  ['Amul Fresh Cold Chain', 'Dairy', 1],
  ['Gokul Milk Agencies', 'Dairy', 1],
  ['Pune Bakehouse Wholesale', 'Bakery', 1],
  ['Britannia Bakery Supply', 'Bakery', 2],
  ['Metro Beverage Agencies', 'Beverages', 2],
  ['Deccan Juice & Soda Co.', 'Beverages', 2],
  ['Shree Ganesh Snack Traders', 'Snacks', 2],
  ['Bharat Namkeen & Chips Dist.', 'Snacks', 2],
  ['Deccan Grain & Oil Traders', 'Groceries', 3],
  ['Annapurna Staples Wholesale', 'Groceries', 3],
  ['Western Masala & Pulses', 'Groceries', 4],
  ['Kiran Personal Care Supply', 'Personal care', 3],
  ['Swastik Hygiene Distributors', 'Personal care', 3],
  ['HomeCare Essentials Pune', 'Household essentials', 3],
];

const PRODUCT_CATALOG = {
  Dairy: [
    ['Full Cream Milk 500ml', 'Amul', 'pack', 3400, 3300, 2600, 15, 7],
    ['Toned Milk 1L', 'Amul', 'pack', 5600, 5400, 4400, 12, 6],
    ['Cow Milk 500ml', 'Gokul', 'pack', 3000, 2900, 2300, 12, 5],
    ['Malai Paneer 200g', 'Amul', 'pack', 9500, 9000, 7200, 8, 12],
    ['Fresh Curd 400g', 'Mother Dairy', 'pack', 4000, 3800, 3000, 10, 10],
    ['Salted Butter 100g', 'Amul', 'pack', 6000, 5800, 4700, 10, 90],
    ['Cheese Slices 200g', 'Amul', 'pack', 14500, 13800, 11200, 6, 120],
    ['Cheese Cubes 200g', 'Britannia', 'pack', 13500, 13000, 10400, 6, 120],
    ['Flavoured Milk Badam 200ml', 'Amul', 'pcs', 2500, 2500, 1900, 12, 90],
    ['Buttermilk Spiced 200ml', 'Amul', 'pcs', 1500, 1500, 1100, 16, 15],
    ['Sweet Lassi 200ml', 'Mother Dairy', 'pcs', 2000, 2000, 1500, 14, 15],
    ['Greek Yogurt 100g', 'Epigamia', 'pcs', 6000, 5600, 4200, 6, 14],
    ['Cow Ghee 500ml', 'Gowardhan', 'pcs', 35500, 34000, 29500, 4, 180],
    ['Buffalo Ghee 200ml', 'Amul', 'pcs', 14500, 14000, 12100, 5, 180],
    ['Fresh Cream 250ml', 'Amul', 'pack', 7200, 6800, 5500, 6, 45],
    ['Condensed Milk 400g', 'Nestle', 'pcs', 15000, 14500, 12200, 4, 180],
    ['Dairy Whitener 200g', 'Nestle', 'pack', 11500, 11000, 9200, 6, 180],
    ['Shrikhand Kesar 250g', 'Chitale', 'pack', 8500, 8000, 6400, 6, 14],
    ['Amrakhand 250g', 'Chitale', 'pack', 9000, 8500, 6800, 5, 14],
    ['Probiotic Curd 200g', 'Amul', 'pack', 2500, 2400, 1900, 8, 12],
    ['Unsalted Butter 100g', 'Mother Dairy', 'pack', 6200, 6000, 4900, 5, 90],
    ['Soy Milk 1L', 'Sofit', 'pack', 15500, 14500, 11500, 4, 120],
  ],
  Bakery: [
    ['White Sandwich Bread 400g', 'Britannia', 'pack', 4500, 4200, 3400, 10, 6],
    ['Brown Bread 400g', 'Modern', 'pack', 5000, 4800, 3800, 8, 6],
    ['Whole Wheat Bread 400g', 'Harvest Gold', 'pack', 5500, 5200, 4100, 8, 7],
    ['Multigrain Bread 400g', 'Britannia', 'pack', 6000, 5600, 4400, 6, 7],
    ['Pav Buns 6pcs', 'Pune Bake', 'pack', 2500, 2400, 1800, 10, 4],
    ['Burger Buns 4pcs', 'Harvest Gold', 'pack', 4000, 3800, 2900, 6, 6],
    ['Pizza Base 2pcs', 'Modern', 'pack', 4500, 4200, 3200, 6, 10],
    ['Elaichi Rusk 300g', 'Britannia', 'pack', 5500, 5200, 4100, 8, 90],
    ['Milk Rusk 200g', 'Parle', 'pack', 3500, 3300, 2600, 8, 90],
    ['Fruit Cake 150g', 'Britannia', 'pack', 4500, 4200, 3300, 6, 45],
    ['Chocolate Muffin 60g', 'Winkies', 'pcs', 2000, 2000, 1500, 10, 30],
    ['Vanilla Cake Slice 70g', 'Winkies', 'pcs', 2000, 2000, 1500, 10, 30],
    ['Khari Puff 200g', 'Pune Bake', 'pack', 5500, 5000, 3800, 6, 45],
    ['Butter Toast 200g', 'Pune Bake', 'pack', 4500, 4200, 3200, 6, 45],
    ['Garlic Bread Loaf 250g', 'Harvest Gold', 'pack', 5500, 5200, 4000, 5, 5],
    ['Croissant Chocolate 50g', 'Bauli', 'pcs', 3500, 3200, 2400, 8, 30],
    ['Pound Cake 200g', 'Britannia', 'pack', 6500, 6000, 4700, 5, 45],
    ['Kulcha Pack 4pcs', 'Modern', 'pack', 4500, 4200, 3200, 6, 7],
  ],
  Beverages: [
    ['Cola 750ml', 'Coca-Cola', 'pcs', 4500, 4300, 3400, 15, 120],
    ['Lemon Soda 750ml', 'Sprite', 'pcs', 4500, 4300, 3400, 12, 120],
    ['Orange Drink 750ml', 'Fanta', 'pcs', 4500, 4300, 3400, 10, 120],
    ['Mango Drink 200ml', 'Frooti', 'pcs', 1500, 1500, 1100, 20, 120],
    ['Mango Drink 1.2L', 'Maaza', 'pcs', 7500, 7000, 5600, 10, 120],
    ['Apple Juice 1L', 'Real', 'pack', 13000, 12000, 9600, 8, 150],
    ['Mixed Fruit Juice 1L', 'Tropicana', 'pack', 13500, 12500, 10000, 8, 150],
    ['Orange Juice 1L', 'Real', 'pack', 13000, 12000, 9600, 6, 150],
    ['Bottled Water 1L', 'Bisleri', 'pcs', 2000, 2000, 1400, 24, 180],
    ['Bottled Water 500ml', 'Kinley', 'pcs', 1000, 1000, 700, 24, 180],
    ['Energy Drink 250ml', 'Red Bull', 'pcs', 12500, 12000, 9800, 8, 180],
    ['Electrolyte Drink 500ml', 'Gatorade', 'pcs', 5000, 4800, 3700, 8, 150],
    ['Iced Tea Lemon 250ml', 'Lipton', 'pcs', 3000, 2800, 2100, 10, 120],
    ['Cold Coffee Can 180ml', 'Nescafe', 'pcs', 4000, 3800, 2900, 10, 150],
    ['Tea Powder 250g', 'Tata Tea', 'pack', 15500, 14500, 12200, 10, 240],
    ['Green Tea 25 bags', 'Lipton', 'pack', 16500, 15500, 12600, 6, 240],
    ['Instant Coffee 50g', 'Nescafe', 'pcs', 18000, 17000, 14200, 6, 240],
    ['Filter Coffee 200g', 'Bru', 'pack', 14500, 13800, 11400, 5, 240],
    ['Health Drink Malt 500g', 'Bournvita', 'pack', 24500, 23000, 19400, 6, 240],
    ['Health Drink Choc 500g', 'Horlicks', 'pack', 25500, 24000, 20200, 6, 240],
    ['Club Soda 750ml', 'Kinley', 'pcs', 2200, 2000, 1500, 12, 180],
    ['Tender Coconut Water 200ml', 'Paper Boat', 'pcs', 4500, 4200, 3200, 10, 120],
  ],
  Snacks: [
    ['Instant Noodles 70g', 'Maggi', 'pack', 1400, 1400, 1100, 24, 180],
    ['Instant Noodles 4-Pack', 'Maggi', 'pack', 5600, 5400, 4400, 12, 180],
    ['Yippee Noodles 70g', 'Sunfeast', 'pack', 1400, 1400, 1080, 16, 180],
    ['Glucose Biscuits 100g', 'Parle-G', 'pack', 1000, 1000, 800, 30, 180],
    ['Marie Gold 200g', 'Britannia', 'pack', 3500, 3300, 2700, 16, 180],
    ['Good Day Butter 100g', 'Britannia', 'pack', 2500, 2400, 1900, 18, 180],
    ['Oreo Vanilla 120g', 'Cadbury', 'pack', 3500, 3300, 2600, 14, 180],
    ['Bourbon Biscuits 150g', 'Britannia', 'pack', 4000, 3800, 3000, 12, 180],
    ['Hide & Seek 120g', 'Parle', 'pack', 4000, 3800, 3000, 10, 180],
    ['Salted Chips 52g', 'Lays', 'pack', 2000, 2000, 1550, 20, 120],
    ['Magic Masala Chips 52g', 'Lays', 'pack', 2000, 2000, 1550, 20, 120],
    ['Cream & Onion Chips 52g', 'Lays', 'pack', 2000, 2000, 1550, 16, 120],
    ['Kurkure Masala Munch 82g', 'PepsiCo', 'pack', 2000, 2000, 1550, 18, 120],
    ['Bhujia Sev 200g', 'Haldiram', 'pack', 5500, 5200, 4100, 10, 120],
    ['Aloo Bhujia 200g', 'Haldiram', 'pack', 5500, 5200, 4100, 10, 120],
    ['Moong Dal Snack 150g', 'Haldiram', 'pack', 4500, 4200, 3300, 8, 120],
    ['Salted Peanuts 150g', 'Balaji', 'pack', 4000, 3800, 2900, 10, 120],
    ['Popcorn Classic 70g', 'Act II', 'pack', 3000, 2800, 2100, 12, 180],
    ['Dairy Milk Chocolate 50g', 'Cadbury', 'pcs', 4500, 4500, 3600, 14, 180],
    ['KitKat 4-Finger 38g', 'Nestle', 'pcs', 3000, 3000, 2350, 14, 180],
    ['Choco Pie 6pcs', 'Lotte', 'pack', 10000, 9500, 7600, 6, 150],
    ['Peanut Butter 340g', 'Pintola', 'pcs', 18500, 17500, 14200, 4, 210],
  ],
  Groceries: [
    ['Chakki Atta 5kg', 'Aashirvaad', 'pack', 26500, 25000, 21800, 10, 120],
    ['Chakki Atta 10kg', 'Aashirvaad', 'pack', 51500, 49000, 43500, 6, 120],
    ['Basmati Rice 1kg', 'India Gate', 'pack', 13500, 12500, 10400, 10, 300],
    ['Kolam Rice 1kg', 'Local Mill', 'pack', 7200, 6800, 5600, 12, 300],
    ['Toor Dal 1kg', 'Tata Sampann', 'pack', 18500, 17500, 15200, 10, 240],
    ['Moong Dal 500g', 'Tata Sampann', 'pack', 8500, 8000, 6700, 8, 240],
    ['Chana Dal 500g', 'Tata Sampann', 'pack', 6200, 5800, 4800, 8, 240],
    ['Masoor Dal 500g', 'Local Mill', 'pack', 6000, 5600, 4600, 6, 240],
    ['Sunflower Oil 1L', 'Fortune', 'pack', 14800, 14000, 12400, 12, 240],
    ['Groundnut Oil 1L', 'Gemini', 'pack', 19500, 18500, 16200, 8, 240],
    ['Mustard Oil 1L', 'Fortune', 'pack', 17500, 16500, 14400, 6, 240],
    ['Crystal Sugar 1kg', 'Madhur', 'pack', 5200, 4900, 4200, 14, 365],
    ['Iodized Salt 1kg', 'Tata', 'pack', 2800, 2800, 2200, 18, 365],
    ['Turmeric Powder 200g', 'Everest', 'pack', 6500, 6200, 5000, 8, 240],
    ['Red Chilli Powder 200g', 'Everest', 'pack', 8800, 8200, 6800, 8, 240],
    ['Coriander Powder 200g', 'MDH', 'pack', 6800, 6400, 5200, 6, 240],
    ['Garam Masala 100g', 'Everest', 'pack', 9200, 8600, 7000, 6, 240],
    ['Poha Thick 500g', 'Fortune', 'pack', 4500, 4200, 3400, 10, 150],
    ['Sooji Rava 500g', 'Fortune', 'pack', 4000, 3800, 3100, 8, 150],
    ['Besan 500g', 'Fortune', 'pack', 6500, 6200, 5000, 8, 150],
    ['Tomato Ketchup 500g', 'Kissan', 'pcs', 12000, 11200, 9000, 8, 210],
    ['Mixed Fruit Jam 500g', 'Kissan', 'pcs', 17500, 16500, 13600, 5, 240],
    ['Oats Classic 500g', 'Quaker', 'pack', 11000, 10200, 8200, 6, 240],
    ['Honey 250g', 'Dabur', 'pcs', 14500, 13800, 11200, 5, 365],
    ['Pasta Penne 500g', 'Bambino', 'pack', 9500, 9000, 7200, 6, 240],
    ['Soy Sauce 200ml', 'Chings', 'pcs', 6500, 6000, 4700, 5, 240],
  ],
  'Personal care': [
    ['Bath Soap 100g', 'Dove', 'pcs', 6500, 6200, 4900, 14, 365],
    ['Bath Soap 125g', 'Lux', 'pcs', 4000, 3800, 3000, 16, 365],
    ['Antibacterial Soap 100g', 'Dettol', 'pcs', 4800, 4500, 3600, 14, 365],
    ['Shampoo Anti-Dandruff 180ml', 'Head & Shoulders', 'pcs', 19500, 18500, 15000, 6, 365],
    ['Shampoo Repair 180ml', 'Dove', 'pcs', 19000, 18000, 14600, 6, 365],
    ['Coconut Hair Oil 200ml', 'Parachute', 'pcs', 10500, 9800, 8100, 10, 365],
    ['Almond Hair Oil 100ml', 'Bajaj', 'pcs', 8000, 7600, 6200, 8, 365],
    ['Toothpaste Strong Teeth 100g', 'Colgate', 'pcs', 6500, 6200, 5000, 14, 365],
    ['Toothpaste Gel 150g', 'Closeup', 'pcs', 10500, 9800, 8000, 8, 365],
    ['Toothbrush Medium', 'Oral-B', 'pcs', 4000, 3800, 2800, 12, 730],
    ['Face Wash Neem 100ml', 'Himalaya', 'pcs', 14500, 13800, 11200, 6, 365],
    ['Body Lotion 200ml', 'Vaseline', 'pcs', 19500, 18500, 15000, 5, 365],
    ['Talcum Powder 100g', 'Ponds', 'pcs', 9500, 9000, 7200, 6, 365],
    ['Handwash Refill 750ml', 'Dettol', 'pack', 12000, 11200, 9000, 8, 365],
    ['Hand Sanitizer 100ml', 'Lifebuoy', 'pcs', 5500, 5000, 3800, 8, 365],
    ['Deodorant Spray 150ml', 'Fogg', 'pcs', 22500, 21000, 16800, 5, 365],
    ['Shaving Foam 196g', 'Gillette', 'pcs', 23500, 22000, 18000, 4, 365],
    ['Razor Blades 5pcs', 'Gillette', 'pack', 11000, 10500, 8500, 6, 730],
    ['Lip Balm 4.5g', 'Nivea', 'pcs', 14500, 13800, 11000, 5, 365],
    ['Cotton Buds 100pcs', 'Tulips', 'pack', 6500, 6000, 4600, 6, 730],
  ],
  'Household essentials': [
    ['Detergent Powder 1kg', 'Surf Excel', 'pack', 14500, 13800, 11600, 12, 365],
    ['Detergent Powder 1kg', 'Tide', 'pack', 11500, 11000, 9200, 10, 365],
    ['Liquid Detergent 1L', 'Ariel', 'pcs', 24500, 23000, 19200, 6, 365],
    ['Dishwash Gel 500ml', 'Vim', 'pcs', 11800, 11200, 9100, 10, 365],
    ['Dishwash Bar 200g', 'Vim', 'pcs', 2500, 2400, 1900, 18, 365],
    ['Floor Cleaner 1L', 'Lizol', 'pcs', 21500, 20000, 16400, 8, 365],
    ['Toilet Cleaner 500ml', 'Harpic', 'pcs', 10500, 9800, 8000, 10, 365],
    ['Glass Cleaner 500ml', 'Colin', 'pcs', 11000, 10500, 8400, 6, 365],
    ['Scrub Pad 3pcs', 'Scotch-Brite', 'pack', 5500, 5000, 3900, 10, 730],
    ['Garbage Bags Medium 30pcs', 'Shalimar', 'pack', 8500, 8000, 6200, 8, 730],
    ['Aluminium Foil 9m', 'Freshwrapp', 'pcs', 9500, 9000, 7200, 6, 730],
    ['Kitchen Tissue Roll', 'Origami', 'pcs', 7500, 7000, 5400, 8, 730],
    ['Napkin Pack 100pcs', 'Origami', 'pack', 5500, 5000, 3800, 8, 730],
    ['Mosquito Liquid Refill 45ml', 'Goodknight', 'pcs', 8800, 8400, 6800, 10, 365],
    ['Incense Sticks 50pcs', 'Cycle', 'pack', 6000, 5500, 4200, 10, 365],
    ['Matchbox Pack 10pcs', 'Home Lite', 'pack', 2000, 2000, 1400, 16, 730],
    ['Air Freshener Spray 220ml', 'Odonil', 'pcs', 16500, 15500, 12600, 5, 365],
    ['Laundry Bar 250g', 'Rin', 'pcs', 2800, 2600, 2100, 16, 365],
    ['AA Batteries 4pcs', 'Eveready', 'pack', 8000, 7500, 5900, 8, 730],
    ['LED Bulb 9W', 'Philips', 'pcs', 12000, 11000, 8600, 6, 730],
  ],
};

function assignScenario(index) {
  // Exact distribution across 150 products:
  // 30 fast_moving, 25 slow_moving, 20 increasing_demand, 15 declining_demand,
  // 20 near_expiry, 20 healthy_stock, 10 low_stock, 10 no_recent_sales
  if (index < 30) return 'fast_moving';
  if (index < 55) return 'slow_moving';
  if (index < 75) return 'increasing_demand';
  if (index < 90) return 'declining_demand';
  if (index < 110) return 'near_expiry';
  if (index < 130) return 'healthy_stock';
  if (index < 140) return 'low_stock';
  return 'no_recent_sales';
}

export function buildDemoDataset({ adminPassword } = {}) {
  const rng = createRng(20261226);
  const createdAt = makeIsoTimestamp(ANCHOR_DATE, 8, 0);

  const store = {
    id: DEMO_STORE_ID,
    name: 'KiranaIQ Demo Mart',
    code: 'STORE-001',
    city: 'Pune',
    state: 'Maharashtra',
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    is_demo: 1,
    created_at: createdAt,
    updated_at: createdAt,
  };

  const user = {
    id: DEMO_USER_ID,
    store_id: DEMO_STORE_ID,
    name: 'Demo Store Admin',
    email: 'demo-admin@kiranaiq.local',
    password_hash: hashDemoPassword(adminPassword),
    role: 'owner',
    is_active: 1,
    is_demo: 1,
    created_at: createdAt,
    updated_at: createdAt,
  };

  const suppliers = SUPPLIER_TEMPLATES.map(([name, categoryFocus, leadTime], idx) => ({
    id: `demo-sup-${String(idx + 1).padStart(3, '0')}`,
    store_id: DEMO_STORE_ID,
    name,
    phone: `98220${String(10001 + idx).padStart(5, '0')}`,
    email: `orders+${idx + 1}@demo-supplier.local`,
    lead_time_days: leadTime,
    notes: `[DEMO] Primary distributor for ${categoryFocus}`,
    is_demo: 1,
    created_at: createdAt,
    updated_at: createdAt,
  }));

  const suppliersByCategory = new Map();
  SUPPLIER_TEMPLATES.forEach(([, cat], idx) => {
    if (!suppliersByCategory.has(cat)) suppliersByCategory.set(cat, []);
    suppliersByCategory.get(cat).push(suppliers[idx]);
  });

  // Build 150 products
  const products = [];
  const productMeta = [];
  let prodIdx = 0;

  for (const [category, items] of Object.entries(PRODUCT_CATALOG)) {
    const catSuppliers = suppliersByCategory.get(category);
    for (const [name, brand, unit, mrpPaise, sellingPaise, unitCostPaise, reorderLevel, shelfLifeDays] of items) {
      const num = prodIdx + 1;
      const supplier = catSuppliers[prodIdx % catSuppliers.length];
      const scenario = assignScenario(prodIdx);
      const isPerishable = category === 'Dairy' || category === 'Bakery' || shelfLifeDays <= 30 ? 1 : 0;

      const product = {
        id: `demo-prod-${String(num).padStart(3, '0')}`,
        store_id: DEMO_STORE_ID,
        default_supplier_id: supplier.id,
        sku: `KIR-${String(num).padStart(3, '0')}`,
        barcode: `890100000${String(num).padStart(4, '0')}`,
        name,
        brand,
        category,
        unit,
        mrp_paise: mrpPaise,
        selling_price_paise: sellingPaise,
        reorder_level: reorderLevel,
        is_perishable: isPerishable,
        is_active: 1,
        is_demo: 1,
        created_at: createdAt,
        updated_at: createdAt,
      };
      products.push(product);
      productMeta.push({ product, unitCostPaise, shelfLifeDays, scenario, supplierId: supplier.id });
      prodIdx += 1;
    }
  }

  // Create 15 consolidated purchases (1 per supplier) covering all 300 batch receipts
  const purchasesMap = new Map();
  const purchases = suppliers.map((sup, idx) => {
    const p = {
      id: `demo-po-${String(idx + 1).padStart(3, '0')}`,
      store_id: DEMO_STORE_ID,
      supplier_id: sup.id,
      created_by: DEMO_USER_ID,
      invoice_number: `DEMO-INV-${String(idx + 1).padStart(3, '0')}`,
      purchased_at: makeIsoTimestamp(addDays(ANCHOR_DATE, -95), 9, 30),
      total_cost_paise: 0,
      status: 'received',
      notes: '[DEMO] Opening & replenishment purchase batch',
      is_demo: 1,
      created_at: makeIsoTimestamp(addDays(ANCHOR_DATE, -95), 9, 30),
    };
    purchasesMap.set(sup.id, p);
    return p;
  });

  const purchaseItems = [];
  const batches = [];
  const batchesByProduct = new Map();
  const stockMovements = [];
  let movementSeq = 1;

  // Build 2 batches per product (300 batches total) with distinct expiry dates
  productMeta.forEach(({ product, unitCostPaise, shelfLifeDays, scenario, supplierId }, idx) => {
    const po = purchasesMap.get(supplierId);
    const num = idx + 1;

    // Choose initial quantities generous enough so 90-day simulated sales never exceed stock
    const baseBatchQty =
      scenario === 'fast_moving'
        ? 90
        : scenario === 'increasing_demand'
        ? 75
        : scenario === 'declining_demand'
        ? 65
        : scenario === 'healthy_stock'
        ? 80
        : scenario === 'low_stock'
        ? 18
        : scenario === 'near_expiry'
        ? 45
        : 40;

    // Ensure distinct expiry dates per product and scenario realism
    const batch1Received = addDays(ANCHOR_DATE, -92);
    const batch2Received = addDays(ANCHOR_DATE, -35);
    const batch1Expiry =
      scenario === 'near_expiry'
        ? addDays(ANCHOR_DATE, 2 + (idx % 5)) // 2..6 days from anchor date
        : addDays(ANCHOR_DATE, Math.max(20, Math.min(shelfLifeDays, 180)));
    const batch2Expiry = addDays(batch1Expiry, Math.max(14, Math.min(shelfLifeDays, 90)));

    const specs = [
      { code: `B${String(num).padStart(3, '0')}-A`, received: batch1Received, expiry: batch1Expiry, qty: baseBatchQty },
      { code: `B${String(num).padStart(3, '0')}-B`, received: batch2Received, expiry: batch2Expiry, qty: baseBatchQty },
    ];

    const productBatches = [];

    for (let b = 0; b < specs.length; b += 1) {
      const spec = specs[b];
      const piId = `demo-pi-${String(num).padStart(3, '0')}-${b + 1}`;
      const batchId = `demo-batch-${String(num).padStart(3, '0')}-${b + 1}`;
      const lineTotal = spec.qty * unitCostPaise;

      purchaseItems.push({
        id: piId,
        purchase_id: po.id,
        product_id: product.id,
        batch_code: spec.code,
        expiry_date: spec.expiry,
        quantity: spec.qty,
        unit_cost_paise: unitCostPaise,
        line_total_paise: lineTotal,
      });
      po.total_cost_paise += lineTotal;

      const batch = {
        id: batchId,
        store_id: DEMO_STORE_ID,
        product_id: product.id,
        supplier_id: supplierId,
        purchase_item_id: piId,
        batch_code: spec.code,
        received_date: spec.received,
        expiry_date: spec.expiry,
        unit_cost_paise: unitCostPaise,
        initial_qty: spec.qty,
        remaining_qty: spec.qty,
        status: 'active',
        is_demo: 1,
        created_at: makeIsoTimestamp(spec.received, 10, 0),
        updated_at: makeIsoTimestamp(spec.received, 10, 0),
      };
      batches.push(batch);
      productBatches.push(batch);

      stockMovements.push({
        id: `demo-mov-${String(movementSeq++).padStart(6, '0')}`,
        store_id: DEMO_STORE_ID,
        product_id: product.id,
        batch_id: batch.id,
        movement_type: 'purchase_receipt',
        quantity_delta: spec.qty,
        balance_after: spec.qty,
        reference_type: 'purchase',
        reference_id: po.id,
        reason: '[DEMO] Initial batch receipt',
        performed_by: DEMO_USER_ID,
        is_demo: 1,
        created_at: makeIsoTimestamp(spec.received, 10, 5),
      });
    }

    batchesByProduct.set(product.id, productBatches);
  });

  // Simulate 90 days of sales history (dayOffset: -89 .. 0 relative to ANCHOR_DATE)
  const sales = [];
  const saleItems = [];
  let saleItemSeq = 1;

  for (let dayOffset = -89; dayOffset <= 0; dayOffset += 1) {
    const saleDate = addDays(ANCHOR_DATE, dayOffset);
    const dayIndex = dayOffset + 90; // 1..90
    const linesForDay = [];

    for (const { product, scenario } of productMeta) {
      let probability = 0.08;
      let maxQty = 2;

      if (scenario === 'fast_moving') {
        probability = 0.42;
        maxQty = 3;
      } else if (scenario === 'slow_moving') {
        probability = 0.04;
        maxQty = 1;
      } else if (scenario === 'increasing_demand') {
        probability = dayIndex <= 45 ? 0.08 : 0.34;
        maxQty = dayIndex <= 45 ? 1 : 3;
      } else if (scenario === 'declining_demand') {
        probability = dayIndex <= 45 ? 0.32 : 0.05;
        maxQty = dayIndex <= 45 ? 3 : 1;
      } else if (scenario === 'near_expiry') {
        probability = 0.06;
        maxQty = 1;
      } else if (scenario === 'healthy_stock') {
        probability = 0.14;
        maxQty = 2;
      } else if (scenario === 'low_stock') {
        probability = 0.18;
        maxQty = 2;
      } else if (scenario === 'no_recent_sales') {
        probability = dayIndex <= 30 ? 0.10 : 0.0;
        maxQty = 1;
      }

      if (rng() > probability) continue;

      const requestedQty = 1 + Math.floor(rng() * maxQty);
      const productBatches = batchesByProduct.get(product.id);
      const totalAvail = productBatches.reduce((sum, b) => sum + b.remaining_qty, 0);
      if (totalAvail <= 0) continue;

      // For low_stock scenario, stop deducting once remaining falls below reorder_level * 0.6
      const qtyToSell = Math.min(requestedQty, totalAvail);
      let left = qtyToSell;

      // FEFO order (earliest expiry first)
      const sortedBatches = [...productBatches].sort((a, b) =>
        (a.expiry_date || '9999-12-31').localeCompare(b.expiry_date || '9999-12-31')
      );

      for (const batch of sortedBatches) {
        if (left <= 0) break;
        if (batch.remaining_qty <= 0) continue;

        const deduct = Math.min(left, batch.remaining_qty);
        batch.remaining_qty -= deduct;
        batch.status = batch.remaining_qty === 0 ? 'depleted' : 'active';
        batch.updated_at = makeIsoTimestamp(saleDate, 17, 30);
        left -= deduct;

        linesForDay.push({
          product,
          batch,
          quantity: deduct,
          unitPricePaise: product.selling_price_paise,
          lineTotalPaise: deduct * product.selling_price_paise,
        });
      }
    }

    if (linesForDay.length === 0) continue;

    // Group day's lines into multi-product bills (up to 6 items per bill)
    const billSize = 6;
    for (let i = 0; i < linesForDay.length; i += billSize) {
      const chunk = linesForDay.slice(i, i + billSize);
      const billNo = sales.length + 1;
      const saleId = `demo-sale-${String(billNo).padStart(4, '0')}`;
      const soldAt = makeIsoTimestamp(saleDate, 10 + (billNo % 10), (billNo * 7) % 60);
      const subtotal = chunk.reduce((sum, item) => sum + item.lineTotalPaise, 0);
      const paymentMethods = ['upi', 'cash', 'card', 'upi'];

      sales.push({
        id: saleId,
        store_id: DEMO_STORE_ID,
        cashier_id: DEMO_USER_ID,
        bill_number: `DEMO-BILL-${String(billNo).padStart(4, '0')}`,
        sold_at: soldAt,
        payment_method: paymentMethods[billNo % paymentMethods.length],
        subtotal_paise: subtotal,
        discount_paise: 0,
        total_paise: subtotal,
        status: 'completed',
        is_demo: 1,
        created_at: soldAt,
      });

      for (const line of chunk) {
        const saleItemId = `demo-si-${String(saleItemSeq++).padStart(5, '0')}`;
        saleItems.push({
          id: saleItemId,
          sale_id: saleId,
          product_id: line.product.id,
          batch_id: line.batch.id,
          quantity: line.quantity,
          unit_price_paise: line.unitPricePaise,
          discount_paise: 0,
          line_total_paise: line.lineTotalPaise,
        });

        // Note: calculate balance_after via replay after all deductions? Better: track replay below so it's exact!
        stockMovements.push({
          id: `demo-mov-${String(movementSeq++).padStart(6, '0')}`,
          store_id: DEMO_STORE_ID,
          product_id: line.product.id,
          batch_id: line.batch.id,
          movement_type: 'sale_deduction',
          quantity_delta: -line.quantity,
          balance_after: 0, // computed deterministically below
          reference_type: 'sale',
          reference_id: saleId,
          reason: '[DEMO] 90-day simulated sale deduction',
          performed_by: DEMO_USER_ID,
          is_demo: 1,
          created_at: soldAt,
        });
      }
    }
  }

  // Recompute exact sequential balance_after per batch across all stock_movements
  const runningBalance = new Map();
  for (const mov of stockMovements) {
    const prev = runningBalance.get(mov.batch_id) || 0;
    const next = prev + mov.quantity_delta;
    mov.balance_after = next;
    runningBalance.set(mov.batch_id, next);
  }

  // Stockout events (kept strictly separate from sales) for low_stock scenario items
  const stockoutEvents = productMeta
    .filter(({ scenario }) => scenario === 'low_stock')
    .slice(0, 8)
    .map(({ product }, idx) => ({
      id: `demo-so-${String(idx + 1).padStart(3, '0')}`,
      store_id: DEMO_STORE_ID,
      product_id: product.id,
      logged_by: DEMO_USER_ID,
      event_type: idx % 2 === 0 ? 'customer_request' : 'shelf_empty',
      requested_qty: 2 + (idx % 3),
      fulfilled_qty: 0,
      observed_at: makeIsoTimestamp(addDays(ANCHOR_DATE, -(idx % 7)), 18, 15),
      notes: '[DEMO] Sample missed-demand observation (not a sale)',
      is_demo: 1,
    }));

  // Sample demo alerts & alert_actions referencing actual near_expiry and low_stock batches
  const alerts = [];
  const alertActions = [];
  const nearExpiryMeta = productMeta.filter(({ scenario }) => scenario === 'near_expiry').slice(0, 5);
  nearExpiryMeta.forEach(({ product }, idx) => {
    const batch = batchesByProduct.get(product.id)[0];
    const alertId = `demo-alert-exp-${String(idx + 1).padStart(3, '0')}`;
    alerts.push({
      id: alertId,
      store_id: DEMO_STORE_ID,
      product_id: product.id,
      batch_id: batch.id,
      alert_type: 'expiry_risk',
      severity: 'high',
      title: `[DEMO] Near-expiry batch: ${product.name}`,
      recommended_action: 'Consider a clearance discount before expiry date.',
      explanation: `[DEMO] Batch ${batch.batch_code} expires on ${batch.expiry_date} with ${batch.remaining_qty} units remaining.`,
      metrics_snapshot_json: JSON.stringify({
        demo: true,
        batchCode: batch.batch_code,
        expiryDate: batch.expiry_date,
        remainingQty: batch.remaining_qty,
      }),
      status: idx === 0 ? 'acknowledged' : 'open',
      is_demo: 1,
      created_at: makeIsoTimestamp(ANCHOR_DATE, 8, 30),
      resolved_at: null,
    });

    if (idx === 0) {
      alertActions.push({
        id: 'demo-action-001',
        alert_id: alertId,
        acted_by: DEMO_USER_ID,
        action_type: 'acknowledged',
        notes: '[DEMO] Reviewed during morning shelf check.',
        created_at: makeIsoTimestamp(ANCHOR_DATE, 9, 15),
      });
    }
  });

  return {
    store,
    user,
    suppliers,
    products,
    purchases,
    purchaseItems,
    batches,
    sales,
    saleItems,
    stockMovements,
    stockoutEvents,
    alerts,
    alertActions,
  };
}
