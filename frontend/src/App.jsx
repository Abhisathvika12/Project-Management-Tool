import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './context/AuthProvider.jsx'
import { PublicOnly, RequireAuth } from './components/AuthRoutes.jsx'
import Layout from './components/Layout.jsx'
import Board from './pages/Board.jsx'
import Dashboard from './pages/Dashboard.jsx'
import MyTasks from './pages/MyTasks.jsx'
import Projects from './pages/Projects.jsx'
import ProjectDetails from './pages/ProjectDetails.jsx'
import Reports from './pages/Reports.jsx'
import Stories from './pages/Stories.jsx'
import Team from './pages/Team.jsx'
import { Login, Signup, Welcome } from './pages/AuthPages.jsx'
import './App.css'

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="welcome" element={<PublicOnly><Welcome /></PublicOnly>} />
          <Route path="login" element={<PublicOnly><Login /></PublicOnly>} />
          <Route path="signup" element={<PublicOnly><Signup /></PublicOnly>} />
          <Route
            element={
              <RequireAuth>
                <Layout />
              </RequireAuth>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="projects" element={<Projects />} />
            <Route path="projects/:projectId" element={<ProjectDetails />} />
            <Route path="/stories" element={<Stories />} />
            <Route path="my-tasks" element={<MyTasks />} />
            <Route path="board" element={<Board />} />
            <Route path="team" element={<Team />} />
            <Route path="reports" element={<Reports />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
