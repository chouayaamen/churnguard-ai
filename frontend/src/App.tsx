import { lazy } from "react";
import { Navigate, Route, Routes } from "react-router-dom";

import Layout from "./components/Layout";

const RevenueCommandCenter = lazy(() => import("./pages/RevenueCommandCenter"));
const AccountsExplorer = lazy(() => import("./pages/AccountsExplorer"));
const AccountDetail = lazy(() => import("./pages/AccountDetail"));
const Cohorts = lazy(() => import("./pages/Cohorts"));
const ModelLab = lazy(() => import("./pages/ModelLab"));
const Assistant = lazy(() => import("./pages/Assistant"));

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<RevenueCommandCenter />} />
        <Route path="/accounts" element={<AccountsExplorer />} />
        <Route path="/accounts/:accountId" element={<AccountDetail />} />
        <Route path="/cohorts" element={<Cohorts />} />
        <Route path="/model" element={<ModelLab />} />
        <Route path="/assistant" element={<Assistant />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
