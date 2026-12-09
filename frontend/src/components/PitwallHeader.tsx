interface PitwallHeaderProps {
    userSub?: string;
    isAdmin: boolean;
    onLogout: () => void;
}

export function PitwallHeader({ userSub, isAdmin, onLogout }: PitwallHeaderProps) {
    return (
        <header className="pitwall-header">
            <div className="racing-stripe" />
            <div
                className="header-inner"
                style={{
                    flexWrap: 'wrap',
                    gap: '0.65rem',
                }}
            >
                <div className="brand" style={{ minWidth: 0 }}>
                    <span className="brand-mark">F1</span>
                    <div style={{ minWidth: 0 }}>
                        <h1
                            style={{
                                fontSize: 'clamp(0.95rem, 4vw, 1.25rem)',
                                margin: 0,
                                lineHeight: 1.2,
                            }}
                        >
                            HISTORICAL TELEMETRY
                        </h1>
                    </div>
                </div>

                <div
                    className="header-status"
                    style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: '0.5rem',
                        minWidth: 0,
                        maxWidth: '100%',
                    }}
                >
                    <span
                        className="mono dim"
                        style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            maxWidth: 'min(220px, 55vw)',
                        }}
                    >
                        {userSub ?? 'User'}
                    </span>
                    <span className={`role-badge ${isAdmin ? 'admin' : 'user'}`}>
                        {isAdmin ? 'ADMIN' : 'USER'}
                    </span>
                    <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ flexShrink: 0 }}
                        onClick={onLogout}
                    >
                        Log out
                    </button>
                </div>
            </div>
        </header>
    );
}
