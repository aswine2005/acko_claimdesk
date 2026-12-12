/**
 * Generates the synthetic seed data used by ClaimDesk Phase 1.
 *
 * The official 2-student-kit JSON files were not available in the workspace,
 * so this script produces a coherent replacement that follows the shapes and
 * rules described in 1-Problem-Statement.pdf and 2-Rules-and-API-Contract.pdf.
 * Swapping in the official files only requires matching the importer in
 * server/src/db/seed.js.
 *
 * Run: npm run seed:generate
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.join(root, "data");
fs.mkdirSync(dataDir, { recursive: true });

const plans = [
  {
    plan_code: "ZD_SHIELD",
    name: "Zero-Dep Shield",
    tagline: "Own damage with zero depreciation on repairs",
    description:
      "Comprehensive own-damage cover with the zero-depreciation add-on. Depreciation is waived for the first two approved claims in a policy year.",
    coverage_type: "own_damage",
    zero_dep_available: true,
    default_zero_dep: true,
    default_ncb_percent: 20,
    default_base_od_premium_inr: 12000,
    sort_order: 1,
  },
  {
    plan_code: "OD_STANDARD",
    name: "Standard Own Damage",
    tagline: "Everyday own-damage cover with standard depreciation",
    description:
      "Comprehensive own-damage cover. Depreciation applies by part type and vehicle age, as set out in the policy rules.",
    coverage_type: "own_damage",
    zero_dep_available: false,
    default_zero_dep: false,
    default_ncb_percent: 20,
    default_base_od_premium_inr: 10000,
    sort_order: 2,
  },
  {
    plan_code: "OD_PLUS",
    name: "Comprehensive Plus",
    tagline: "Higher IDV, zero-dep and priority handling",
    description:
      "A comprehensive own-damage product for newer cars. Zero-depreciation is available, and higher-value claims are handled by a senior assessor.",
    coverage_type: "own_damage",
    zero_dep_available: true,
    default_zero_dep: true,
    default_ncb_percent: 25,
    default_base_od_premium_inr: 15000,
    sort_order: 3,
  },
  {
    plan_code: "TP_ONLY",
    name: "Third-Party Liability",
    tagline: "Mandatory third-party cover only",
    description:
      "Third-party liability cover. Own-damage repairs to the insured car are not covered by this product, which is useful for showing the contrast with own-damage plans.",
    coverage_type: "third_party",
    zero_dep_available: false,
    default_zero_dep: false,
    default_ncb_percent: 0,
    default_base_od_premium_inr: 0,
    sort_order: 4,
  },
];

const policies = [
  {
    policy_number: "MP-1001",
    customer: {
      customer_id: "CUS-001",
      full_name: "Arjun Mehta",
      email: "arjun.mehta@example.com",
      phone: "+91 98400 11001",
      address: "12/4 Lake View Residency, Teynampet, Chennai 600018",
    },
    vehicle: {
      registration_number: "TN 09 AB 1234",
      make: "Maruti Suzuki",
      model: "Baleno",
      variant: "Zeta",
      year: 2021,
      first_registration_date: "2021-06-15",
    },
    idv_inr: 650000,
    start_date: "2026-01-01",
    end_date: "2026-12-31",
    zero_dep_addon: true,
    ncb_percent: 20,
    base_od_premium_inr: 12000,
  },
  {
    policy_number: "MP-1002",
    customer: {
      customer_id: "CUS-002",
      full_name: "Priya Nair",
      email: "priya.nair@example.com",
      phone: "+91 99010 22002",
      address: "48 Palm Grove, Indiranagar, Bengaluru 560038",
    },
    vehicle: {
      registration_number: "KA 01 MJ 4821",
      make: "Hyundai",
      model: "Creta",
      variant: "SX",
      year: 2020,
      first_registration_date: "2020-09-10",
    },
    idv_inr: 920000,
    start_date: "2026-02-01",
    end_date: "2027-01-31",
    zero_dep_addon: true,
    ncb_percent: 25,
    base_od_premium_inr: 15000,
  },
  {
    policy_number: "MP-1003",
    customer: {
      customer_id: "CUS-003",
      full_name: "Rohan Patel",
      email: "rohan.patel@example.com",
      phone: "+91 97250 33003",
      address: "7 Sunrise Avenue, Satellite, Ahmedabad 380015",
    },
    vehicle: {
      registration_number: "GJ 01 XY 9034",
      make: "Tata",
      model: "Nexon",
      variant: "XZ",
      year: 2022,
      first_registration_date: "2022-03-22",
    },
    idv_inr: 780000,
    start_date: "2026-03-01",
    end_date: "2027-02-28",
    zero_dep_addon: false,
    ncb_percent: 15,
    base_od_premium_inr: 11000,
  },
  {
    policy_number: "MP-1004",
    customer: {
      customer_id: "CUS-004",
      full_name: "Sneha Iyer",
      email: "sneha.iyer@example.com",
      phone: "+91 98410 44004",
      address: "22 Besant Nagar 3rd Cross, Chennai 600090",
    },
    vehicle: {
      registration_number: "TN 10 CZ 7788",
      make: "Honda",
      model: "City",
      variant: "ZX",
      year: 2019,
      first_registration_date: "2019-07-05",
    },
    idv_inr: 700000,
    start_date: "2026-01-15",
    end_date: "2027-01-14",
    zero_dep_addon: true,
    ncb_percent: 30,
    base_od_premium_inr: 14000,
  },
  {
    policy_number: "MP-1005",
    customer: {
      customer_id: "CUS-005",
      full_name: "Vikram Singh",
      email: "vikram.singh@example.com",
      phone: "+91 98100 55005",
      address: "B-14 Green Park Extension, New Delhi 110016",
    },
    vehicle: {
      registration_number: "DL 3C AB 5521",
      make: "Kia",
      model: "Seltos",
      variant: "HTX",
      year: 2023,
      first_registration_date: "2023-01-18",
    },
    idv_inr: 1250000,
    start_date: "2026-04-01",
    end_date: "2027-03-31",
    zero_dep_addon: true,
    ncb_percent: 10,
    base_od_premium_inr: 18000,
  },
  {
    policy_number: "MP-1006",
    customer: {
      customer_id: "CUS-006",
      full_name: "Ananya Rao",
      email: "ananya.rao@example.com",
      phone: "+91 98860 66006",
      address: "5th Block, Koramangala, Bengaluru 560095",
    },
    vehicle: {
      registration_number: "KA 05 MN 3312",
      make: "Toyota",
      model: "Innova Crysta",
      variant: "GX",
      year: 2018,
      first_registration_date: "2018-11-30",
    },
    idv_inr: 1050000,
    start_date: "2026-05-01",
    end_date: "2027-04-30",
    zero_dep_addon: false,
    ncb_percent: 35,
    base_od_premium_inr: 16000,
  },
  {
    policy_number: "MP-1007",
    customer: {
      customer_id: "CUS-007",
      full_name: "Mohammed Faizan",
      email: "mohammed.faizan@example.com",
      phone: "+91 98200 77007",
      address: "301 Sea Breeze, Andheri West, Mumbai 400058",
    },
    vehicle: {
      registration_number: "MH 01 AR 6610",
      make: "Skoda",
      model: "Kushaq",
      variant: "Style",
      year: 2022,
      first_registration_date: "2022-08-12",
    },
    idv_inr: 880000,
    start_date: "2026-06-01",
    end_date: "2027-05-31",
    zero_dep_addon: true,
    ncb_percent: 20,
    base_od_premium_inr: 13000,
  },
  {
    policy_number: "MP-1008",
    customer: {
      customer_id: "CUS-008",
      full_name: "Kavya Menon",
      email: "kavya.menon@example.com",
      phone: "+91 98470 88008",
      address: "18 Marine Drive, Kochi 682031",
    },
    vehicle: {
      registration_number: "KL 07 BC 2045",
      make: "Volkswagen",
      model: "Virtus",
      variant: "Topline",
      year: 2023,
      first_registration_date: "2023-05-25",
    },
    idv_inr: 980000,
    start_date: "2026-07-01",
    end_date: "2027-06-30",
    zero_dep_addon: true,
    ncb_percent: 15,
    base_od_premium_inr: 12500,
  },
  {
    policy_number: "MP-1009",
    customer: {
      customer_id: "CUS-009",
      full_name: "Aditya Kulkarni",
      email: "aditya.kulkarni@example.com",
      phone: "+91 98220 99009",
      address: "Flat 8B, Baner Road, Pune 411045",
    },
    vehicle: {
      registration_number: "MH 12 DE 8899",
      make: "Mahindra",
      model: "XUV700",
      variant: "AX7",
      year: 2024,
      first_registration_date: "2024-02-14",
    },
    idv_inr: 1450000,
    start_date: "2026-08-01",
    end_date: "2027-07-31",
    zero_dep_addon: true,
    ncb_percent: 5,
    base_od_premium_inr: 21000,
  },
  {
    policy_number: "MP-1010",
    customer: {
      customer_id: "CUS-010",
      full_name: "Isha Verma",
      email: "isha.verma@example.com",
      phone: "+91 98390 10010",
      address: "C-22 Gomti Nagar, Lucknow 226010",
    },
    vehicle: {
      registration_number: "UP 16 FG 1122",
      make: "Maruti Suzuki",
      model: "Swift",
      variant: "VXi",
      year: 2020,
      first_registration_date: "2020-12-01",
    },
    idv_inr: 480000,
    start_date: "2026-09-01",
    end_date: "2027-08-31",
    zero_dep_addon: false,
    ncb_percent: 25,
    base_od_premium_inr: 8000,
  },
  {
    policy_number: "MP-1011",
    customer: {
      customer_id: "CUS-011",
      full_name: "Naveen Reddy",
      email: "naveen.reddy@example.com",
      phone: "+91 99490 11011",
      address: "401 Cyber Heights, Madhapur, Hyderabad 500081",
    },
    vehicle: {
      registration_number: "TS 09 HJ 4455",
      make: "Hyundai",
      model: "Verna",
      variant: "SX",
      year: 2021,
      first_registration_date: "2021-04-09",
    },
    idv_inr: 720000,
    start_date: "2026-10-01",
    end_date: "2027-09-30",
    zero_dep_addon: true,
    ncb_percent: 20,
    base_od_premium_inr: 11500,
  },
  {
    policy_number: "MP-1012",
    customer: {
      customer_id: "CUS-012",
      full_name: "Fatima Sheikh",
      email: "fatima.sheikh@example.com",
      phone: "+91 98430 12012",
      address: "9 Race Course Road, Coimbatore 641018",
    },
    vehicle: {
      registration_number: "TN 22 KL 6677",
      make: "Renault",
      model: "Kiger",
      variant: "RXZ",
      year: 2022,
      first_registration_date: "2022-10-19",
    },
    idv_inr: 610000,
    start_date: "2026-01-01",
    end_date: "2026-12-31",
    zero_dep_addon: false,
    ncb_percent: 0,
    base_od_premium_inr: 9000,
  },
  {
    policy_number: "MP-1013",
    customer: {
      customer_id: "CUS-001",
      full_name: "Arjun Mehta",
      email: "arjun.mehta@example.com",
      phone: "+91 98400 11001",
      address: "12/4 Lake View Residency, Teynampet, Chennai 600018",
    },
    vehicle: {
      registration_number: "TN 09 CD 5566",
      make: "Maruti Suzuki",
      model: "Grand Vitara",
      variant: "Zeta",
      year: 2024,
      first_registration_date: "2024-05-20",
    },
    idv_inr: 1100000,
    start_date: "2026-01-01",
    end_date: "2026-12-31",
    zero_dep_addon: false,
    ncb_percent: 20,
    base_od_premium_inr: 15000,
  },
];

const planByPolicy = {
  "MP-1001": "ZD_SHIELD",
  "MP-1002": "ZD_SHIELD",
  "MP-1003": "OD_STANDARD",
  "MP-1004": "ZD_SHIELD",
  "MP-1005": "OD_PLUS",
  "MP-1006": "OD_STANDARD",
  "MP-1007": "ZD_SHIELD",
  "MP-1008": "OD_PLUS",
  "MP-1009": "ZD_SHIELD",
  "MP-1010": "OD_STANDARD",
  "MP-1011": "ZD_SHIELD",
  "MP-1012": "OD_STANDARD",
  "MP-1013": "TP_ONLY",
};

const planByCode = Object.fromEntries(plans.map((plan) => [plan.plan_code, plan]));
for (const policy of policies) {
  policy.plan_code = planByPolicy[policy.policy_number] || "OD_STANDARD";
  const plan = planByCode[policy.plan_code];
  if (!plan.zero_dep_available) policy.zero_dep_addon = false;
  if (plan.coverage_type === "third_party") {
    policy.ncb_percent = 0;
    policy.base_od_premium_inr = 0;
  }
}

const garages = [
  { garage_id: "G-001", name: "ACKO Auto Care - Anna Nagar", address: "142 2nd Avenue, Anna Nagar", city: "Chennai", state: "Tamil Nadu", pincode: "600040", network: true, latitude: 13.085, longitude: 80.2101, phone: "+91 44 4210 1101", rating: 4.6 },
  { garage_id: "G-002", name: "Sri Balaji Auto Works", address: "12 Anna Salai, Teynampet", city: "Chennai", state: "Tamil Nadu", pincode: "600018", network: true, latitude: 13.0339, longitude: 80.2476, phone: "+91 44 4210 1102", rating: 4.4 },
  { garage_id: "G-003", name: "Chennai Motor Clinic", address: "88 Peters Road, Royapettah", city: "Chennai", state: "Tamil Nadu", pincode: "600014", network: false, latitude: 13.052, longitude: 80.25, phone: "+91 44 4210 1103", rating: 4.1 },
  { garage_id: "G-004", name: "Guindy Car Spa", address: "5 GST Road, Guindy", city: "Chennai", state: "Tamil Nadu", pincode: "600032", network: true, latitude: 13.0067, longitude: 80.2206, phone: "+91 44 4210 1104", rating: 4.3 },
  { garage_id: "G-005", name: "Namma Auto Works", address: "21 100 Feet Road, Indiranagar", city: "Bengaluru", state: "Karnataka", pincode: "560038", network: true, latitude: 12.9784, longitude: 77.6408, phone: "+91 80 4120 2201", rating: 4.7 },
  { garage_id: "G-006", name: "Indiranagar Car Care", address: "14 CMH Road, Indiranagar", city: "Bengaluru", state: "Karnataka", pincode: "560038", network: false, latitude: 12.978, longitude: 77.638, phone: "+91 80 4120 2202", rating: 4.0 },
  { garage_id: "G-007", name: "Whitefield Motor Works", address: "77 ITPL Main Road, Whitefield", city: "Bengaluru", state: "Karnataka", pincode: "560066", network: true, latitude: 12.9698, longitude: 77.75, phone: "+91 80 4120 2203", rating: 4.5 },
  { garage_id: "G-008", name: "Koramangala Dent Studio", address: "5th Block, 80 Feet Road, Koramangala", city: "Bengaluru", state: "Karnataka", pincode: "560095", network: false, latitude: 12.9352, longitude: 77.6245, phone: "+91 80 4120 2204", rating: 4.2 },
  { garage_id: "G-009", name: "Andheri Auto Hub", address: "Plot 9, Link Road, Andheri West", city: "Mumbai", state: "Maharashtra", pincode: "400058", network: true, latitude: 19.1136, longitude: 72.8697, phone: "+91 22 4130 3301", rating: 4.6 },
  { garage_id: "G-010", name: "Powai Car Clinic", address: "Hiranandani Gardens, Powai", city: "Mumbai", state: "Maharashtra", pincode: "400076", network: false, latitude: 19.1176, longitude: 72.906, phone: "+91 22 4130 3302", rating: 4.0 },
  { garage_id: "G-011", name: "Thane Motor Works", address: "Ghodbunder Road, Thane West", city: "Thane", state: "Maharashtra", pincode: "400601", network: true, latitude: 19.2183, longitude: 72.9781, phone: "+91 22 4130 3303", rating: 4.4 },
  { garage_id: "G-012", name: "Dadar Dent Experts", address: "Senapati Bapat Marg, Dadar West", city: "Mumbai", state: "Maharashtra", pincode: "400028", network: false, latitude: 19.0176, longitude: 72.8442, phone: "+91 22 4130 3304", rating: 4.1 },
  { garage_id: "G-013", name: "Dwarka Auto Care", address: "Sector 12 Market, Dwarka", city: "New Delhi", state: "Delhi", pincode: "110075", network: true, latitude: 28.5921, longitude: 77.046, phone: "+91 11 4140 4401", rating: 4.5 },
  { garage_id: "G-014", name: "Saket Car Studio", address: "Press Enclave Road, Saket", city: "New Delhi", state: "Delhi", pincode: "110017", network: false, latitude: 28.5245, longitude: 77.2066, phone: "+91 11 4140 4402", rating: 4.2 },
  { garage_id: "G-015", name: "Connaught Motor Works", address: "Baba Kharak Singh Marg", city: "New Delhi", state: "Delhi", pincode: "110001", network: true, latitude: 28.6304, longitude: 77.2177, phone: "+91 11 4140 4403", rating: 4.3 },
  { garage_id: "G-016", name: "Baner Auto Works", address: "Baner Road, Baner", city: "Pune", state: "Maharashtra", pincode: "411045", network: true, latitude: 18.559, longitude: 73.7868, phone: "+91 20 4150 5501", rating: 4.6 },
  { garage_id: "G-017", name: "Kothrud Car Clinic", address: "Paud Road, Kothrud", city: "Pune", state: "Maharashtra", pincode: "411038", network: false, latitude: 18.5074, longitude: 73.8077, phone: "+91 20 4150 5502", rating: 4.0 },
  { garage_id: "G-018", name: "Hinjewadi Motor Hub", address: "Phase 1, Hinjewadi", city: "Pune", state: "Maharashtra", pincode: "411057", network: true, latitude: 18.5912, longitude: 73.7389, phone: "+91 20 4150 5503", rating: 4.4 },
  { garage_id: "G-019", name: "Gachibowli Auto Care", address: "Financial District Road, Gachibowli", city: "Hyderabad", state: "Telangana", pincode: "500032", network: true, latitude: 17.4401, longitude: 78.3489, phone: "+91 40 4160 6601", rating: 4.7 },
  { garage_id: "G-020", name: "Jubilee Hills Car Works", address: "Road No. 36, Jubilee Hills", city: "Hyderabad", state: "Telangana", pincode: "500033", network: false, latitude: 17.4239, longitude: 78.4118, phone: "+91 40 4160 6602", rating: 4.1 },
  { garage_id: "G-021", name: "Madhapur Motor Clinic", address: "Ayyappa Society, Madhapur", city: "Hyderabad", state: "Telangana", pincode: "500081", network: true, latitude: 17.4483, longitude: 78.3915, phone: "+91 40 4160 6603", rating: 4.4 },
  { garage_id: "G-022", name: "RS Puram Auto Works", address: "DB Road, RS Puram", city: "Coimbatore", state: "Tamil Nadu", pincode: "641002", network: true, latitude: 11.0066, longitude: 76.9492, phone: "+91 422 4170 7701", rating: 4.4 },
  { garage_id: "G-023", name: "Peelamedu Car Care", address: "Avinashi Road, Peelamedu", city: "Coimbatore", state: "Tamil Nadu", pincode: "641004", network: false, latitude: 11.0267, longitude: 77.0064, phone: "+91 422 4170 7702", rating: 4.1 },
  { garage_id: "G-024", name: "Marine Drive Motor Works", address: "Marine Drive, Ernakulam", city: "Kochi", state: "Kerala", pincode: "682031", network: true, latitude: 9.981, longitude: 76.2766, phone: "+91 484 4180 8801", rating: 4.5 },
];

const line = (part_type, description, amount_inr) => ({
  part_type,
  description,
  amount_inr,
});

const claims = [
  {
    claim_id: "CL-1001",
    policy_number: "MP-1001",
    claim_type: "accident",
    incident_date: "2026-11-18",
    reported_at: "2026-11-19T10:15:00",
    description:
      "Rear bumper and boot lid damaged when another car reversed into mine in the office parking lot. No injuries.",
    garage_id: "G-002",
    status: "FAST_TRACK_APPROVED",
    flags: [],
    missing_documents: [],
    provided_documents: ["RC", "DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS"],
    estimated_payable_inr: 14000,
    status_updated_at: "2026-11-20T09:30:00",
    reminders_sent: 0,
    estimate_lines: [
      line("plastic", "Rear bumper replacement", 12000),
      line("paint", "Bumper and boot lid painting", 4500),
      line("labour", "Fitting and alignment labour", 2000),
    ],
    documents: [
      { doc_type: "RC", file_name: "rc-mp1001.pdf" },
      { doc_type: "DRIVING_LICENCE", file_name: "dl-arjun.jpg" },
      { doc_type: "REPAIR_ESTIMATE", file_name: "estimate-balaji.pdf" },
      { doc_type: "PHOTOS", file_name: "rear-damage.jpg" },
    ],
    notes: [
      {
        message: "Estimate is under ₹25,000 and the garage is in-network. Fast-track approved.",
        created_at: "2026-11-20T09:25:00",
        actor: "Demo Ops",
      },
    ],
  },
  {
    claim_id: "CL-1002",
    policy_number: "MP-1002",
    claim_type: "accident",
    incident_date: "2026-12-05",
    reported_at: "2026-12-06T18:40:00",
    description:
      "Front-left fender and headlamp cracked after a two-wheeler brushed the car at a junction. Vehicle is driveable.",
    garage_id: "G-007",
    status: "DOCS_PENDING",
    flags: [],
    missing_documents: ["RC", "PHOTOS"],
    provided_documents: ["DRIVING_LICENCE", "REPAIR_ESTIMATE"],
    estimated_payable_inr: 0,
    status_updated_at: "2026-12-07T11:20:00",
    reminders_sent: 0,
    estimate_lines: [
      line("metal", "Front-left fender repair", 18000),
      line("glass", "Headlamp assembly replacement", 11000),
      line("paint", "Fender and bonnet blending", 3000),
    ],
    documents: [
      { doc_type: "DRIVING_LICENCE", file_name: "dl-priya.jpg" },
      { doc_type: "REPAIR_ESTIMATE", file_name: "estimate-whitefield.pdf" },
    ],
    notes: [
      {
        message: "RC copy and damage photos not received yet. Reminder sent to customer.",
        created_at: "2026-12-07T11:20:00",
        actor: "Demo Ops",
      },
    ],
  },
  {
    claim_id: "CL-1003",
    policy_number: "MP-1003",
    claim_type: "flood",
    incident_date: "2026-11-28",
    reported_at: "2026-11-29T08:05:00",
    description:
      "Car was parked in a low-lying area during heavy rain. Water entered up to the door sills; upholstery and wiring are wet.",
    garage_id: "G-016",
    status: "MANUAL_REVIEW",
    flags: [],
    missing_documents: [],
    provided_documents: ["RC", "PHOTOS", "REPAIR_ESTIMATE"],
    estimated_payable_inr: 0,
    status_updated_at: "2026-12-01T16:10:00",
    reminders_sent: 0,
    estimate_lines: [
      line("labour", "Interior strip, dry and refit", 16000),
      line("plastic", "Door trim and under-dash parts", 12000),
      line("paint", "Underbody anti-rust treatment", 8000),
      line("metal", "Seat frame treatment", 10000),
    ],
    documents: [
      { doc_type: "RC", file_name: "rc-mp1003.pdf" },
      { doc_type: "PHOTOS", file_name: "flood-damage-1.jpg" },
      { doc_type: "PHOTOS", file_name: "flood-damage-2.jpg" },
      { doc_type: "REPAIR_ESTIMATE", file_name: "estimate-baner.pdf" },
    ],
    notes: [
      {
        message:
          "Customer says water entered through the driver-side door. Awaiting garage inspection notes before approving.",
        created_at: "2026-12-01T16:10:00",
        actor: "Demo Ops",
      },
    ],
  },
  {
    claim_id: "CL-1004",
    policy_number: "MP-1004",
    claim_type: "accident",
    incident_date: "2026-12-02",
    reported_at: "2026-12-02T21:30:00",
    description:
      "Major front-end collision with a median barrier. Both airbags deployed, chassis rail bent and the car is not driveable.",
    garage_id: "G-003",
    status: "SENIOR_REVIEW",
    flags: ["TOTAL_LOSS_CANDIDATE", "HIGH_VALUE"],
    missing_documents: [],
    provided_documents: ["RC", "DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS"],
    estimated_payable_inr: 0,
    status_updated_at: "2026-12-03T10:00:00",
    reminders_sent: 0,
    estimate_lines: [
      line("metal", "Chassis rail and apron repair", 280000),
      line("metal", "Front crossmember replacement", 120000),
      line("plastic", "Bumper, grille and trim", 60000),
      line("glass", "Windshield replacement", 35000),
      line("labour", "Body labour and jig work", 90000),
      line("paint", "Full front-end paint", 35000),
    ],
    documents: [
      { doc_type: "RC", file_name: "rc-mp1004.pdf" },
      { doc_type: "DRIVING_LICENCE", file_name: "dl-sneha.jpg" },
      { doc_type: "REPAIR_ESTIMATE", file_name: "estimate-chennai-clinic.pdf" },
      { doc_type: "PHOTOS", file_name: "front-end-1.jpg" },
      { doc_type: "PHOTOS", file_name: "front-end-2.jpg" },
    ],
    notes: [
      {
        message:
          "Gross estimate is above 75% of IDV. Escalated to senior assessor for total-loss evaluation.",
        created_at: "2026-12-03T10:00:00",
        actor: "Demo Ops",
      },
    ],
  },
  {
    claim_id: "CL-1005",
    policy_number: "MP-1005",
    claim_type: "glass",
    incident_date: "2026-10-14",
    reported_at: "2026-10-14T17:45:00",
    description:
      "Windshield cracked after a stone hit on the highway. No other damage to the car.",
    garage_id: "G-015",
    status: "SETTLED",
    flags: [],
    missing_documents: [],
    provided_documents: ["RC", "PHOTOS", "REPAIR_ESTIMATE"],
    estimated_payable_inr: 8500,
    status_updated_at: "2026-10-18T12:00:00",
    reminders_sent: 0,
    estimate_lines: [
      line("glass", "OEM windshield replacement", 8500),
      line("labour", "Fitting and sealing", 1000),
    ],
    documents: [
      { doc_type: "RC", file_name: "rc-mp1005.pdf" },
      { doc_type: "PHOTOS", file_name: "windshield.jpg" },
      { doc_type: "REPAIR_ESTIMATE", file_name: "estimate-connaught.pdf" },
    ],
    notes: [
      {
        message: "Glass claim approved and settled. Customer opted for network garage replacement.",
        created_at: "2026-10-18T12:00:00",
        actor: "Demo Ops",
      },
    ],
  },
  {
    claim_id: "CL-1006",
    policy_number: "MP-1006",
    claim_type: "accident",
    incident_date: "2026-11-21",
    reported_at: "2026-11-22T09:10:00",
    description:
      "Driver-side door dented and mirror cracked while reversing out of a basement parking space.",
    garage_id: "G-008",
    status: "CUSTOMER_CONFIRMATION_PENDING",
    flags: ["NCB_ADVISORY"],
    missing_documents: [],
    provided_documents: ["RC", "DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS"],
    estimated_payable_inr: 12000,
    status_updated_at: "2026-11-23T14:00:00",
    reminders_sent: 0,
    estimate_lines: [
      line("metal", "Driver-side door dent repair", 8000),
      line("glass", "Mirror glass replacement", 2500),
      line("paint", "Door repaint", 4000),
    ],
    documents: [
      { doc_type: "RC", file_name: "rc-mp1006.pdf" },
      { doc_type: "DRIVING_LICENCE", file_name: "dl-ananya.jpg" },
      { doc_type: "REPAIR_ESTIMATE", file_name: "estimate-koramangala.pdf" },
      { doc_type: "PHOTOS", file_name: "door-dent.jpg" },
    ],
    notes: [
      {
        message:
          "Estimated payout is lower than the NCB at stake. Explanation sent to customer for a decision.",
        created_at: "2026-11-23T14:00:00",
        actor: "Demo Ops",
      },
    ],
  },
  {
    claim_id: "CL-1007",
    policy_number: "MP-1011",
    claim_type: "accident",
    incident_date: "2026-09-20",
    reported_at: "2026-09-21T13:25:00",
    description:
      "Rear-right quarter panel and tail lamp damaged in a minor collision at a toll plaza.",
    garage_id: "G-021",
    status: "REJECT_RECOMMENDED",
    flags: ["POLICY_INACTIVE"],
    missing_documents: [],
    provided_documents: ["RC", "DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS"],
    estimated_payable_inr: 0,
    status_updated_at: "2026-09-22T10:40:00",
    reminders_sent: 0,
    estimate_lines: [
      line("metal", "Quarter panel repair", 18000),
      line("glass", "Tail lamp replacement", 6000),
      line("paint", "Quarter panel paint", 3000),
    ],
    documents: [
      { doc_type: "RC", file_name: "rc-mp1011.pdf" },
      { doc_type: "DRIVING_LICENCE", file_name: "dl-naveen.jpg" },
      { doc_type: "REPAIR_ESTIMATE", file_name: "estimate-madhapur.pdf" },
      { doc_type: "PHOTOS", file_name: "quarter-panel.jpg" },
    ],
    notes: [
      {
        message:
          "Incident date is before the policy start date (2026-10-01). Rejection recommended; do not notify until a human confirms.",
        created_at: "2026-09-22T10:40:00",
        actor: "Demo Ops",
      },
    ],
  },
  {
    claim_id: "CL-1008",
    policy_number: "MP-1007",
    claim_type: "accident",
    incident_date: "2026-12-01",
    reported_at: "2026-12-01T23:50:00",
    description:
      "Car hit a road divider late at night. Driver stated at the scene that he had been drinking.",
    garage_id: "G-009",
    status: "REJECTED",
    flags: ["EXCLUSION"],
    missing_documents: [],
    provided_documents: ["RC", "DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS"],
    estimated_payable_inr: 0,
    status_updated_at: "2026-12-04T11:15:00",
    reminders_sent: 0,
    estimate_lines: [
      line("metal", "Front bumper reinforcement", 22000),
      line("plastic", "Bumper cover and grille", 18000),
      line("paint", "Front-end paint", 8000),
      line("labour", "Body labour", 10000),
    ],
    documents: [
      { doc_type: "RC", file_name: "rc-mp1007.pdf" },
      { doc_type: "DRIVING_LICENCE", file_name: "dl-faizan.jpg" },
      { doc_type: "REPAIR_ESTIMATE", file_name: "estimate-andheri.pdf" },
      { doc_type: "PHOTOS", file_name: "divider-impact.jpg" },
    ],
    notes: [
      {
        message:
          "Customer confirmed alcohol involvement at the scene. M-6 exclusion applies. Rejection approved by senior and communicated.",
        created_at: "2026-12-04T11:15:00",
        actor: "Demo Ops",
      },
    ],
  },
  {
    claim_id: "CL-1009",
    policy_number: "MP-1008",
    claim_type: "accident",
    incident_date: "2026-11-30",
    reported_at: "2026-12-01T09:00:00",
    description:
      "Rear-left door and C-pillar damaged when a bus changed lanes and scraped the car.",
    garage_id: "G-024",
    status: "APPROVED",
    flags: [],
    missing_documents: [],
    provided_documents: ["RC", "DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS"],
    estimated_payable_inr: 31000,
    status_updated_at: "2026-12-02T15:30:00",
    reminders_sent: 0,
    estimate_lines: [
      line("metal", "Rear-left door skin replacement", 22000),
      line("metal", "C-pillar repair", 8000),
      line("paint", "Door and pillar paint", 6000),
      line("labour", "Fitting labour", 3000),
    ],
    documents: [
      { doc_type: "RC", file_name: "rc-mp1008.pdf" },
      { doc_type: "DRIVING_LICENCE", file_name: "dl-kavya.jpg" },
      { doc_type: "REPAIR_ESTIMATE", file_name: "estimate-marine-drive.pdf" },
      { doc_type: "PHOTOS", file_name: "rear-door.jpg" },
    ],
    notes: [
      {
        message: "Documents verified. Estimate approved and sent for settlement.",
        created_at: "2026-12-02T15:30:00",
        actor: "Demo Ops",
      },
    ],
  },
  {
    claim_id: "CL-1010",
    policy_number: "MP-1009",
    claim_type: "accident",
    incident_date: "2026-10-05",
    reported_at: "2026-10-06T12:00:00",
    description:
      "Front bumper, grille and parking sensors damaged after hitting a stray dog on the expressway.",
    garage_id: "G-019",
    status: "AUTO_CLOSED",
    flags: [],
    missing_documents: ["DRIVING_LICENCE"],
    provided_documents: ["RC", "REPAIR_ESTIMATE", "PHOTOS"],
    estimated_payable_inr: 0,
    status_updated_at: "2026-11-05T12:00:00",
    reminders_sent: 3,
    estimate_lines: [
      line("plastic", "Front bumper assembly", 65000),
      line("plastic", "Grille and sensor mounts", 25000),
      line("labour", "Bumper fitting and sensor calibration", 20000),
      line("paint", "Front bumper paint", 10000),
    ],
    documents: [
      { doc_type: "RC", file_name: "rc-mp1009.pdf" },
      { doc_type: "REPAIR_ESTIMATE", file_name: "estimate-gachibowli.pdf" },
      { doc_type: "PHOTOS", file_name: "bumper-damage.jpg" },
    ],
    notes: [
      {
        message:
          "Three reminders sent for the driving licence. No response within 15 days; claim auto-closed.",
        created_at: "2026-11-05T12:00:00",
        actor: "Demo Ops",
      },
    ],
  },
  {
    claim_id: "CL-1011",
    policy_number: "MP-1010",
    claim_type: "accident",
    incident_date: "2026-12-10",
    reported_at: "2026-12-10T18:30:00",
    description:
      "Left-side mirror and front fender scraped while squeezing past a truck in slow traffic.",
    garage_id: "G-013",
    status: "SUBMITTED",
    flags: [],
    missing_documents: [],
    provided_documents: ["PHOTOS"],
    estimated_payable_inr: 0,
    status_updated_at: "2026-12-10T18:30:00",
    reminders_sent: 0,
    estimate_lines: [
      line("plastic", "Mirror housing replacement", 6500),
      line("metal", "Front fender repair", 11000),
      line("paint", "Fender and mirror paint", 4500),
    ],
    documents: [{ doc_type: "PHOTOS", file_name: "side-scrape.jpg" }],
    notes: [],
  },
  {
    claim_id: "CL-1012",
    policy_number: "MP-1012",
    claim_type: "theft",
    incident_date: "2026-12-04",
    reported_at: "2026-12-06T07:50:00",
    description:
      "Car was not found in the overnight parking spot. Local police were informed the same morning.",
    garage_id: null,
    status: "DOCS_PENDING",
    flags: ["LATE_INTIMATION"],
    missing_documents: ["FIR", "BOTH_KEYS"],
    provided_documents: ["RC", "DRIVING_LICENCE"],
    estimated_payable_inr: 0,
    status_updated_at: "2026-12-06T10:00:00",
    reminders_sent: 0,
    estimate_lines: [],
    documents: [
      { doc_type: "RC", file_name: "rc-mp1012.pdf" },
      { doc_type: "DRIVING_LICENCE", file_name: "dl-fatima.jpg" },
    ],
    notes: [
      {
        message:
          "Theft claim: FIR copy and both keys are still pending. Reported more than 7 days after incident date.",
        created_at: "2026-12-06T10:00:00",
        actor: "Demo Ops",
      },
    ],
  },
  {
    claim_id: "CL-1013",
    policy_number: "MP-1002",
    claim_type: "accident",
    incident_date: "2026-12-06",
    reported_at: "2026-12-06T19:10:00",
    description:
      "Rear bumper scratched in a parking lot one day after the previous claim. Customer says it is a separate incident.",
    garage_id: "G-009",
    status: "MANUAL_REVIEW",
    flags: ["DUPLICATE_SUSPECTED", "LATE_INTIMATION"],
    missing_documents: [],
    provided_documents: ["RC", "DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS"],
    estimated_payable_inr: 0,
    status_updated_at: "2026-12-07T09:15:00",
    reminders_sent: 0,
    estimate_lines: [
      line("plastic", "Rear bumper repair", 9000),
      line("paint", "Rear bumper paint", 4000),
      line("labour", "Bumper fitting", 2000),
    ],
    documents: [
      { doc_type: "RC", file_name: "rc-mp1002.pdf" },
      { doc_type: "DRIVING_LICENCE", file_name: "dl-priya.jpg" },
      { doc_type: "REPAIR_ESTIMATE", file_name: "estimate-andheri-2.pdf" },
      { doc_type: "PHOTOS", file_name: "rear-bumper.jpg" },
    ],
    notes: [
      {
        message:
          "Possible duplicate of CL-1002 on the same policy (incident one day apart). Checking with the customer.",
        created_at: "2026-12-07T09:15:00",
        actor: "Demo Ops",
      },
    ],
  },
];

for (const claim of claims) {
  if (claim.gross_estimate_inr === undefined) {
    claim.gross_estimate_inr = claim.estimate_lines.reduce((sum, l) => sum + l.amount_inr, 0);
  }
}

fs.writeFileSync(path.join(dataDir, "plans.json"), JSON.stringify(plans, null, 2));
fs.writeFileSync(path.join(dataDir, "policies.json"), JSON.stringify(policies, null, 2));
fs.writeFileSync(path.join(dataDir, "garages.json"), JSON.stringify(garages, null, 2));
fs.writeFileSync(path.join(dataDir, "seed_claims.json"), JSON.stringify(claims, null, 2));

console.log(
  `Generated ${policies.length} policies, ${plans.length} plans, ${garages.length} garages and ${claims.length} seed claims in data/`
);
