import fs from "node:fs";
import { after, before, beforeEach, test } from "node:test";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} from "@firebase/rules-unit-testing";
import {
  Timestamp,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc
} from "firebase/firestore";

const PROJECT_ID = "demo-expense-tracker";
const [HOST, PORT] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080").split(":");

let testEnv;

function alice() {
  return testEnv.authenticatedContext("alice", { email: "alice@example.com" });
}

function bob() {
  return testEnv.authenticatedContext("bob", { email: "bob@example.com" });
}

function profile(uid, overrides = {}) {
  return {
    uid,
    fullName: "Alice Example",
    email: "alice@example.com",
    currency: "INR",
    theme: "system",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides
  };
}

function category(overrides = {}) {
  return {
    categoryName: "Food",
    icon: "utensils",
    color: "#F97316",
    isDefault: false,
    isArchived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides
  };
}

function expense(overrides = {}) {
  return {
    title: "Lunch",
    amountPaise: 25000,
    categoryId: "food",
    expenseDate: Timestamp.fromDate(new Date("2026-01-15T12:00:00Z")),
    paymentMethod: "upi",
    description: "Team lunch",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides
  };
}

function goal(overrides = {}) {
  return {
    goalName: "Emergency fund",
    targetAmountPaise: 10000000,
    targetDate: Timestamp.fromDate(new Date("2026-12-31T12:00:00Z")),
    description: "Six months of expenses",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides
  };
}

function contribution(overrides = {}) {
  return {
    amountPaise: 500000,
    contributionDate: Timestamp.fromDate(new Date("2026-03-01T12:00:00Z")),
    notes: "Monthly saving",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides
  };
}

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: fs.readFileSync("firestore.rules", "utf8"),
      host: HOST,
      port: Number(PORT)
    }
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

after(async () => {
  await testEnv?.cleanup();
});

test("denies unauthenticated reads and writes", async () => {
  const anon = testEnv.unauthenticatedContext();
  await assertFails(getDoc(doc(anon.firestore(), "users/alice")));
  await assertFails(setDoc(doc(anon.firestore(), "users/alice"), profile("alice")));
});

test("allows an owner to create a valid profile", async () => {
  const db = alice().firestore();
  await assertSucceeds(setDoc(doc(db, "users/alice"), profile("alice")));
});

test("rejects profile writes for another user or invalid schema", async () => {
  const bobDb = bob().firestore();
  const aliceDb = alice().firestore();
  const missingCurrency = profile("alice");
  delete missingCurrency.currency;

  await assertFails(setDoc(doc(bobDb, "users/alice"), profile("alice")));
  await assertFails(setDoc(doc(aliceDb, "users/alice"), missingCurrency));
  await assertFails(setDoc(doc(aliceDb, "users/alice"), profile("alice", { theme: "neon" })));
  await assertFails(setDoc(doc(aliceDb, "users/alice"), { ...profile("alice"), role: "admin" }));
});

test("allows category creation and blocks cross-user access", async () => {
  const db = alice().firestore();
  await assertSucceeds(setDoc(doc(db, "users/alice/categories/food"), category()));
  await assertFails(getDoc(doc(bob().firestore(), "users/alice/categories/food")));
});

test("requires an existing category and valid schema for expenses", async () => {
  const db = alice().firestore();
  await assertFails(setDoc(doc(db, "users/alice/expenses/e1"), expense()));
  await assertSucceeds(setDoc(doc(db, "users/alice/categories/food"), category()));
  await assertSucceeds(setDoc(doc(db, "users/alice/expenses/e1"), expense()));
  await assertFails(setDoc(doc(db, "users/alice/expenses/e2"), expense({ amountPaise: 0 })));
  await assertFails(setDoc(doc(db, "users/alice/expenses/e2"), expense({ paymentMethod: "crypto" })));
  await assertFails(setDoc(doc(db, "users/alice/expenses/e2"), { ...expense(), isReimbursed: true }));
});

test("allows valid expense updates but not createdAt changes", async () => {
  const db = alice().firestore();
  await assertSucceeds(setDoc(doc(db, "users/alice/categories/food"), category()));
  await assertSucceeds(setDoc(doc(db, "users/alice/expenses/e1"), expense()));

  await assertSucceeds(updateDoc(doc(db, "users/alice/expenses/e1"), {
    title: "Updated lunch",
    updatedAt: serverTimestamp()
  }));

  await assertFails(updateDoc(doc(db, "users/alice/expenses/e1"), {
    createdAt: Timestamp.fromMillis(1),
    updatedAt: serverTimestamp()
  }));
});

test("validates budget payloads and category references", async () => {
  const db = alice().firestore();
  const base = {
    categoryId: null,
    budgetAmountPaise: 500000,
    month: 2,
    year: 2026,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  await assertSucceeds(setDoc(doc(db, "users/alice/budgets/2026-02-overall"), base));
  await assertFails(setDoc(doc(db, "users/alice/budgets/2026-13-overall"), { ...base, month: 13 }));
  await assertFails(setDoc(doc(db, "users/alice/budgets/2026-02-missing"), {
    ...base,
    categoryId: "missing"
  }));

  await assertSucceeds(setDoc(doc(db, "users/alice/categories/food"), category()));
  await assertSucceeds(setDoc(doc(db, "users/alice/budgets/2026-02-food"), {
    ...base,
    categoryId: "food"
  }));
});

test("requires an existing goal for contributions", async () => {
  const db = alice().firestore();
  await assertFails(setDoc(doc(db, "users/alice/savingsGoals/goal1/contributions/c1"), contribution()));

  await assertSucceeds(setDoc(doc(db, "users/alice/savingsGoals/goal1"), goal()));
  await assertSucceeds(setDoc(doc(db, "users/alice/savingsGoals/goal1/contributions/c1"), contribution()));
  await assertFails(setDoc(doc(db, "users/alice/savingsGoals/goal1/contributions/c2"), contribution({ amountPaise: -1 })));
});

test("allows owners to clean up orphaned contributions", async () => {
  const db = alice().firestore();
  await assertSucceeds(setDoc(doc(db, "users/alice/savingsGoals/goal1"), goal()));
  await assertSucceeds(setDoc(doc(db, "users/alice/savingsGoals/goal1/contributions/c1"), contribution()));
  await assertSucceeds(deleteDoc(doc(db, "users/alice/savingsGoals/goal1")));
  await assertSucceeds(deleteDoc(doc(db, "users/alice/savingsGoals/goal1/contributions/c1")));
});

test("prevents another user from reading or deleting owner data", async () => {
  const db = alice().firestore();
  await assertSucceeds(setDoc(doc(db, "users/alice/categories/food"), category()));
  await assertSucceeds(setDoc(doc(db, "users/alice/expenses/e1"), expense()));

  const bobDb = bob().firestore();
  await assertFails(getDoc(doc(bobDb, "users/alice/expenses/e1")));
  await assertFails(deleteDoc(doc(bobDb, "users/alice/expenses/e1")));
});

test("wallets, income and schedules enforce ownership and valid references", async () => {
  const db = alice().firestore();
  const other = bob().firestore();
  const wallet = doc(db,"users/alice/wallets/bank");
  const entry = doc(db,"users/alice/income/pay");
  const schedule = doc(db,"users/alice/recurring/pay");
  const payment = {title:"Pay",walletId:"bank",amountPaise:2500};
  await assertFails(setDoc(entry,{...payment,date:Timestamp.now()}));
  await assertSucceeds(setDoc(wallet,{title:"Bank",opening:0,archived:false}));
  await assertSucceeds(setDoc(entry,{...payment,date:Timestamp.now()}));
  await assertFails(updateDoc(entry,{amountPaise:-1}));
  await assertSucceeds(setDoc(schedule,{...payment,kind:"income",frequency:"monthly",categoryId:null,
    paymentMethod:"cash",anchor:31,nextDate:"2027-01-31",active:true}));
  await assertFails(updateDoc(schedule,{frequency:"invalid"}));
  await assertFails(updateDoc(schedule,{kind:"expense"}));
  for (const ref of [wallet,entry,schedule]) {
    await assertFails(getDoc(doc(other,ref.path)));
    await assertFails(deleteDoc(doc(other,ref.path)));
  }
});
