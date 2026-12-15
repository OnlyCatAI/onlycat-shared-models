export enum RepaymentPlanState {
    AwaitingAuthorisation = "awaiting_authorisation",
    Active = "active",
    /** A payment was declined and Stripe is retrying it; back to active if a retry succeeds. */
    PastDue = "past_due",
    Completed = "completed",
    Cancelled = "cancelled",
    Failed = "failed"
}

export enum RepaymentPlanReason {
    Repair = "repair",
    SubscriptionArrears = "subscription_arrears",
    Other = "other"
}

export const REPAYMENT_PLAN_MIN_MONTHS = 1;
export const REPAYMENT_PLAN_MAX_MONTHS = 24;

/** States in which a device's repayment plan still needs or takes money; a device may have only one. */
export const OPEN_REPAYMENT_PLAN_STATES: readonly RepaymentPlanState[] = [
    RepaymentPlanState.AwaitingAuthorisation,
    RepaymentPlanState.Active,
    RepaymentPlanState.PastDue
];

/**
 * Whether an admin should act on a plan: a payment is failing (Stripe is still retrying, so a new
 * card can save it), or the plan failed and no one has marked it followed up yet.
 */
export function repaymentPlanNeedsAttention(plan: Pick<DeviceRepaymentPlan, "state" | "followedUpAt">): boolean {
    return (
        plan.state === RepaymentPlanState.PastDue ||
        (plan.state === RepaymentPlanState.Failed && !plan.followedUpAt)
    );
}

export type RepaymentScheduleInput =
    | { mode: "total"; totalAmount: number; months: number }
    | { mode: "monthly"; monthlyAmount: number; months: number };

export interface RepaymentSchedule {
    months: number;
    /** Each of the first months - 1 payments, in pence. */
    monthlyAmount: number;
    /** The last payment, in pence; carries any remainder so the total is exact. */
    finalAmount: number;
    totalAmount: number;
    /** Every payment in order, in pence. */
    payments: number[];
}

export type RepaymentScheduleResult = { ok: true; schedule: RepaymentSchedule } | { ok: false; error: string };

/**
 * Splits money owed into monthly payments. Amounts are whole pence.
 * Given a total, the monthly amount is rounded down and the final payment takes the remainder
 * (£100.00 over 3 months: £33.33, £33.33, £33.34). Given a monthly amount, every payment is equal.
 */
export function calculateRepaymentSchedule(input: RepaymentScheduleInput): RepaymentScheduleResult {
    const { months } = input;

    if (!Number.isInteger(months) || months < REPAYMENT_PLAN_MIN_MONTHS || months > REPAYMENT_PLAN_MAX_MONTHS) {
        return {
            ok: false,
            error: `Months must be a whole number from ${REPAYMENT_PLAN_MIN_MONTHS} to ${REPAYMENT_PLAN_MAX_MONTHS}.`
        };
    }

    let monthlyAmount: number;
    let finalAmount: number;

    if (input.mode === "total") {
        if (!Number.isInteger(input.totalAmount) || input.totalAmount <= 0) {
            return { ok: false, error: "Total must be more than £0.00." };
        }
        monthlyAmount = Math.floor(input.totalAmount / months);
        finalAmount = input.totalAmount - monthlyAmount * (months - 1);
        if (monthlyAmount <= 0) {
            return { ok: false, error: "Total is too small to split over that many months." };
        }
    } else {
        if (!Number.isInteger(input.monthlyAmount) || input.monthlyAmount <= 0) {
            return { ok: false, error: "Monthly amount must be more than £0.00." };
        }
        monthlyAmount = input.monthlyAmount;
        finalAmount = input.monthlyAmount;
    }

    const payments = [...Array<number>(months - 1).fill(monthlyAmount), finalAmount];

    return {
        ok: true,
        schedule: {
            months,
            monthlyAmount,
            finalAmount,
            totalAmount: monthlyAmount * (months - 1) + finalAmount,
            payments
        }
    };
}

/** Parses a pounds string such as "33.5" or "£1,200.00" into whole pence, or null if it isn't one. */
export function parsePoundsToPence(value: string): number | null {
    const cleaned = value.replace(/[£,\s]/g, "");
    if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
        return null;
    }
    const [pounds, fraction = ""] = cleaned.split(".");
    return Number(pounds) * 100 + Number(fraction.padEnd(2, "0"));
}

export function formatPence(pence: number, currency = "gbp"): string {
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: currency.toUpperCase() }).format(
        pence / 100
    );
}

export class DeviceRepaymentPlan {
    idx?: number;
    deviceId: string;
    state: RepaymentPlanState;
    reason: RepaymentPlanReason;
    totalAmount: number;
    months: number;
    monthlyAmount: number;
    finalAmount: number;
    currency: string;
    paymentsMade: number;
    amountPaid: number;
    stripeCustomerId: string | null;
    stripeSubscriptionId: string | null;
    stripeScheduleId: string | null;
    notes: string | null;
    changeUserId: number | null;
    /** When an admin marked a failed plan as followed up with the customer. */
    followedUpAt: Date | null;
    followedUpUserId: number | null;
    createdAt: Date | null;
    updatedAt: Date | null;
    [key: string]: any; // Allow any additional properties

    constructor(initObj: Partial<DeviceRepaymentPlan> & Record<string, any>) {
        this.idx = initObj.idx;
        this.deviceId = initObj.deviceId!;
        this.state = initObj.state ?? RepaymentPlanState.AwaitingAuthorisation;
        this.reason = initObj.reason ?? RepaymentPlanReason.Other;
        this.totalAmount = Number(initObj.totalAmount ?? 0);
        this.months = Number(initObj.months ?? 0);
        this.monthlyAmount = Number(initObj.monthlyAmount ?? 0);
        this.finalAmount = Number(initObj.finalAmount ?? 0);
        this.currency = initObj.currency || "gbp";
        this.paymentsMade = Number(initObj.paymentsMade ?? 0);
        this.amountPaid = Number(initObj.amountPaid ?? 0);
        this.stripeCustomerId = initObj.stripeCustomerId || null;
        this.stripeSubscriptionId = initObj.stripeSubscriptionId || null;
        this.stripeScheduleId = initObj.stripeScheduleId || null;
        this.notes = initObj.notes || null;
        this.changeUserId = initObj.changeUserId ?? null;
        this.followedUpAt = initObj.followedUpAt ? new Date(initObj.followedUpAt) : null;
        this.followedUpUserId = initObj.followedUpUserId ?? null;
        this.createdAt = initObj.createdAt ? new Date(initObj.createdAt) : null;
        this.updatedAt = initObj.updatedAt ? new Date(initObj.updatedAt) : null;

        // Assign other properties from initObj to this instance. `in` also sees the
        // prototype's getters (payments, amountRemaining), which can't be assigned.
        for (const key in initObj) {
            if (initObj.hasOwnProperty(key) && !(key in this)) {
                this[key] = initObj[key];
            }
        }
    }

    /** Every payment in order, in pence. */
    get payments(): number[] {
        if (this.months < 1) {
            return [];
        }
        return [...Array<number>(this.months - 1).fill(this.monthlyAmount), this.finalAmount];
    }

    get amountRemaining(): number {
        return Math.max(0, this.totalAmount - this.amountPaid);
    }
}
