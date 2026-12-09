import { useCallback, useRef } from 'react';
import { AdminControls } from './components/AdminControls';
import { AuthScreen } from './components/AuthScreen';
import { PitwallHeader } from './components/PitwallHeader';
import { clearRaceStreamSession, RaceBroadcastView } from './components/RaceBroadcastView';
import { useAuthSession } from './hooks/useAuthSession';
import { useRaceData } from './hooks/useRaceData';

export function App() {
    const resetRaceDataRef = useRef<() => void>(() => {});

    const handleSessionCleared = useCallback(() => {
        resetRaceDataRef.current();
        clearRaceStreamSession();
    }, []);

    const {
        token,
        decoded,
        isAdmin,
        verification,
        confirmingLink,
        linkError,
        handleLogout,
        handleAuthenticated,
        handleRegistrationStarted,
        resetVerification,
    } = useAuthSession(handleSessionCleared);

    const {
        races,
        selectedRaceId,
        setSelectedRaceId,
        drivers,
        loadingRaces,
        loadingDrivers,
        attachedCars,
        loadRaces,
        handleRaceImportCompleted,
        handleCarAttached,
        resetRaceData,
    } = useRaceData(token);

    resetRaceDataRef.current = resetRaceData;

    if (!token) {
        return (
            <AuthScreen
                verification={verification}
                confirmingLink={confirmingLink}
                linkError={linkError}
                onAuthenticated={handleAuthenticated}
                onRegistrationStarted={handleRegistrationStarted}
                onResetVerification={resetVerification}
            />
        );
    }

    return (
        <div className="app-shell" style={{ minHeight: '100dvh', overflowX: 'hidden' }}>
            <PitwallHeader
                userSub={decoded?.sub}
                isAdmin={isAdmin}
                onLogout={handleLogout}
            />

            <main
                className="pitwall-main"
                style={{
                    width: '100%',
                    boxSizing: 'border-box',
                }}
            >
                {isAdmin && (
                    <AdminControls
                        races={races}
                        selectedRaceId={selectedRaceId}
                        onSelectRace={setSelectedRaceId}
                        drivers={drivers}
                        onRacesChanged={loadRaces}
                        onRaceImportCompleted={handleRaceImportCompleted}
                        onCarAttached={handleCarAttached}
                    />
                )}

                <RaceBroadcastView
                    races={races}
                    selectedRaceId={selectedRaceId}
                    onSelectRace={setSelectedRaceId}
                    drivers={drivers}
                    loadingRaces={loadingRaces}
                    loadingDrivers={loadingDrivers}
                    attachedCars={attachedCars}
                />
            </main>
        </div>
    );
}
