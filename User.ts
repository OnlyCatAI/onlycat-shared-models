/**
 * A user's own guidance state (epoch ms values). Only sent for the signed-in
 * user's own User. Updates are merged key by key (nested maps too), and null
 * clears a key.
 */
export interface UserGuidance {
    /** deviceId -> when this user hid that device's setup guide. */
    hiddenSetup?: Record<string, number | null>;
    /** `${deviceId}:${step}` -> when this user skipped an optional setup step. */
    skippedSetupSteps?: Record<string, number | null>;
    /** tip id -> when the tip was dismissed or acted on. */
    tips?: Record<string, number | null>;
    lastTipAt?: number | null;
}

export class User {
    id: number;
    sub: string | null;
    email: string | null;
    name: string | null;
    description: string | null;
    avatarUrl: string | null;
    /**
     * True when avatarUrl is a photo the user uploaded in the app; false when
     * it mirrors their sign-in provider (Auth0/Google) picture. Only sent for
     * the signed-in user's own User.
     */
    avatarCustom?: boolean;
    userLevel?: "ADMIN" | null;
    guidance?: UserGuidance | null;

    [key: string]: any; // Allow any additional properties

    constructor(initObj: Partial<User> & Record<string, any>) {
        this.id = initObj.id!;
        this.sub = initObj.sub ?? null;
        this.email = initObj.email ?? null;
        this.name = initObj.name ?? null;
        this.description = initObj.description ?? null;
        this.avatarUrl = initObj.avatarUrl ?? null;
        this.avatarCustom = initObj.avatarCustom;
        this.userLevel = initObj.userLevel;
        this.guidance = initObj.guidance;

        // Assign other properties from initObj to this instance
        for (const key in initObj) {
            if (initObj.hasOwnProperty(key) && !this.hasOwnProperty(key)) {
                this[key] = initObj[key];
            }
        }
    }
}
