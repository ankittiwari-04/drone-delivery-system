import { createContext, useContext, useState, type ReactNode } from 'react';

export type UserRole = 'Admin' | 'Pilot' | 'Client';

interface AuthContextType {
    role: UserRole;
    setRole: (role: UserRole) => void;
    // For Client role, we might want to track which drone they belong to
    clientId: string | null;
    setClientId: (id: string | null) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
    const [role, setRole] = useState<UserRole>('Admin');
    const [clientId, setClientId] = useState<string | null>(null);

    return (
        <AuthContext.Provider value={{ role, setRole, clientId, setClientId }}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};
