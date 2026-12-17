import { Navigate, Route, Routes } from "react-router-dom";

import Layout from "./components/Layout";
import AccountDetail from "./pages/AccountDetail";
import AccountsExplorer from "./pages/AccountsExplorer";
import ModelLab from "./pages/ModelLab";
import RevenueCommandCenter from "./pages/RevenueCommandCenter";

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<RevenueCommandCenter />} />
        <Route path="/accounts" element={<AccountsExplorer />} />
        <Route path="/accounts/:accountId" element={<AccountDetail />} />
        <Route path="/model" element={<ModelLab />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
