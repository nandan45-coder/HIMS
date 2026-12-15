ALTER TYPE "Role" RENAME VALUE 'RECEPTIONIST' TO 'RECEPTION';
ALTER TYPE "Role" ADD VALUE 'LAB';

ALTER TABLE "User" ADD COLUMN "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
                   ADD COLUMN "demoPassword" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "Session" (
    "tokenHash" CHAR(64) PRIMARY KEY,
    "userId" UUID NOT NULL,
    "hospitalId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "Session_hospitalId_userId_fkey" FOREIGN KEY ("hospitalId", "userId") REFERENCES "User"("hospitalId", "id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Session_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "Session_hospitalId_userId_idx" ON "Session" ("hospitalId", "userId");
CREATE INDEX "Session_expiresAt_idx" ON "Session" ("expiresAt");
