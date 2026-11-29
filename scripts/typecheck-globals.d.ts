// Types and names for scripts/typecheck.js (the type check of index.html). Nothing here runs in the app.

// Libraries the page loads from a CDN with <script src=...>; not described in detail yet (any).
declare var firebase: any;   // firebase-app / auth / database compat 10.12.0 (gstatic)
declare var XLSX: any;       // SheetJS 0.18.5 (jsDelivr)
declare var Chart: any;      // Chart.js (jsDelivr)
declare var THREE: any;      // three.js 0.149.0, loaded on demand (jsDelivr)

// Set as window.<name> = … inside a phase's IIFE (so no inline script declares them by name).
declare var _placePick: (() => string) | undefined;   // today's workplace on the home card: 'field' | 'pack' | ''

/** One check-in / check-out session (Firebase records/{id}). Only these fields may be used in checked code. */
type RudyRecord = {
  id?: string;
  empId: string;          // = the person's Firebase Auth uid
  date: string;           // 'YYYY-MM-DD' (Israel)
  checkIn?: string;       // 'HH:MM'
  checkOut?: string | null;   // 'HH:MM'; null / missing while still at work
  checkInTs?: number | null;   // null on a session typed in by hand
  checkOutTs?: number | null;
  isLate?: boolean;
  otMin?: number;         // the day's paid OT, stored on the day's last completed session
  note?: string;
  place?: string;         // 'pack' = a packing-house (โรงแพ็ค) day
  lastEditedTs?: number;
};
/** A finished session (both times present). */
type DoneRecord = RudyRecord & { checkIn: string; checkOut: string };

/** A team member (Firebase employees/{uid}); curUser is the signed-in one. */
type RudyUser = {
  id: string;
  name: string;
  email?: string;
  role?: string;          // 'admin' | 'subadmin' | 'employee'
  dept?: string;
};

/** The pay formula of one month (getPayCfg). Minutes for dN / dF, hours for otAfter, ₪ for rates. */
type PayCfg = {
  rate: number; otRate: number; dN: number; dF: number; otAfter: number;
  fromStart: boolean; brk: string; packBrk: boolean;
  breaks: Array<[number, number]>; old: boolean; v?: number;
};

/** The deduction figures of one person for one month (getDedCfg). */
type DedCfg = { cp: number; house: number; hins: number };
