export interface DecodedToken {
    sub?: string;
    roles?: string[];
    authorities?: string[];
    role?: string;
    scope?: string;
    exp?: number;
}

export function decodeJwt(token: string | null): DecodedToken | null {
    if (!token) {
        return null;
    }
    try {
        const parts = token.split('.');
        if (parts.length < 2) {
            return null;
        }
        const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
        return JSON.parse(atob(padded)) as DecodedToken;
    } catch {
        return null;
    }
}

export function isAdminToken(token: string | null): boolean {
    const decoded = decodeJwt(token);
    if (!decoded) {
        return false;
    }
    const listClaims = [
        ...(Array.isArray(decoded.roles) ? decoded.roles : []),
        ...(Array.isArray(decoded.authorities) ? decoded.authorities : []),
    ];
    if (typeof decoded.role === 'string') {
        listClaims.push(decoded.role);
    }
    if (typeof decoded.scope === 'string') {
        listClaims.push(...decoded.scope.split(' '));
    }
    return listClaims.some((item) => item === 'ROLE_ADMIN' || item === 'ADMIN');
}