import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import {
  AuthProvider,
  getRoleHomePath,
  useAuth,
  type Role,
} from './contexts/AuthContext'
import Login from './pages/Login'
import VictimPortal from './pages/VictimPortal'
import { ResponderPortal } from './pages/ResponderPortal'
import { AmbulancePortal } from './pages/AmbulancePortal'
import { HospitalPortal } from './pages/HospitalPortal'
import { AdminPortal } from './pages/AdminPortal'

function ProtectedRoute({
  allowedRole,
  children,
}: {
  allowedRole: Role
  children: ReactNode
}) {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950 text-sm text-slate-300">
        Loading CrashLink…
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  if (user.role !== allowedRole) {
    return <Navigate to={getRoleHomePath(user.role)} replace />
  }

  return <>{children}</>
}

function HomeRedirect() {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950 text-sm text-slate-300">
        Loading CrashLink…
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  return <Navigate to={getRoleHomePath(user.role)} replace />
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<HomeRedirect />} />

          <Route
            path="/victim"
            element={
              <ProtectedRoute allowedRole="VICTIM">
                <VictimPortal />
              </ProtectedRoute>
            }
          />
          <Route
            path="/responder"
            element={
              <ProtectedRoute allowedRole="RESPONDER">
                <ResponderPortal />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ambulance_driver"
            element={
              <ProtectedRoute allowedRole="AMBULANCE_DRIVER">
                <AmbulancePortal />
              </ProtectedRoute>
            }
          />
          <Route
            path="/hospital_staff"
            element={
              <ProtectedRoute allowedRole="HOSPITAL_STAFF">
                <HospitalPortal />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRole="ADMIN">
                <AdminPortal />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}