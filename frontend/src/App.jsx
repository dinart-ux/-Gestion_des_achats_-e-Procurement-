import {
    BrowserRouter,
    Routes,
    Route,
    Navigate,
    useLocation,
} from 'react-router-dom';

import './App.css';

import Login from './Views/Login';
import PasswordRecovery from './Views/PasswordRecovery';
import Menu from './Views/Menu';
import NotificationsSocket from './service/notificationsSocket';
import { getStoredUser } from './service/roleUtils';
import { ToastProvider } from './components/notifications/ToastContext';
import { DialogProvider } from './components/dialogs/DialogContext.jsx';

function AppRoutes() {
    const location = useLocation();
    const token = localStorage.getItem('token');
    const user = getStoredUser();

    const isLogged = Boolean(token && user && user.role != null);

    return (
    <>
        {isLogged && <NotificationsSocket />}

        <Routes location={location}>
            <Route
                path="/login"
                element={
                    isLogged
                        ? <Navigate to="/menu" replace />
                        : <Login />
                }
            />
            <Route path="/forgot-password" element={<PasswordRecovery mode="forgot" />} />
            <Route path="/reset-password" element={<PasswordRecovery mode="reset" />} />

            <Route
                path="/menu/*"
                element={
                    isLogged
                        ? <Menu />
                        : <Navigate to="/login" replace />
                }
            />

            <Route
                path="*"
                element={
                    <Navigate
                        to={isLogged ? '/menu' : '/login'}
                        replace
                    />
                }
            />
        </Routes>
    </>
);
}

export default function App() {
    return (
        <ToastProvider>
            <DialogProvider>
                <BrowserRouter>
                    <AppRoutes />
                </BrowserRouter>
            </DialogProvider>
        </ToastProvider>
    );
}
