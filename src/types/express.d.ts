// "Declaration merging": add our own `user` property to Express's Request type,
// so `req.user` is typed everywhere after requireAuth has run.
import type { Role, UserStatus } from "../generated/prisma/client.js";

declare global {
    namespace Express {
        interface Request {
            user?: {
                id: string;
                role: Role;
                status: UserStatus;
            };
        }
    }
}

export { };