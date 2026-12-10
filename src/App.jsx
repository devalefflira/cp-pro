import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import MainLayout from './layouts/MainLayout';
import OperacaoEmpresa from './components/OperacaoEmpresa';
import EmpresaProvider from './contexts/EmpresaProvider';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Grupos from './pages/Grupos';
import IncluirLancamento from './pages/IncluirLancamento';
import Listagem from './pages/Listagem';
import Relatorios from './pages/Relatorios';
import Tarefas from './pages/Tarefas';
import Calculadoras from './pages/Calculadoras';
import RelatorioDiarioPrint from './pages/RelatorioDiarioPrint';
import Etiquetas from './pages/Etiquetas';
import EtiquetasPrint from './pages/EtiquetasPrint';
import RelatorioPeriodoPrint from './pages/RelatorioPeriodoPrint';
import RelatorioFornecedorPrint from './pages/RelatorioFornecedorPrint';
import Planos from './pages/Planos';
import Despesas from './pages/Despesas';
import RelatorioDrePrint from './pages/RelatorioDrePrint';
import RelatorioDespesasCentroCustoPrint from './pages/RelatorioDespesasCentroCustoPrint';
import RelatorioDespesasFornecedorPrint from './pages/RelatorioDespesasFornecedorPrint';
import RelatorioEvolucaoContaPrint from './pages/RelatorioEvolucaoContaPrint';

import ConciliacaoV2 from './pages/ConciliacaoV2';
import UsuariosAdmin from './pages/UsuariosAdmin';
import EmpresasAdmin from './pages/EmpresasAdmin';
import ContasPagar from './pages/ContasPagar';
import MovimentoCaixa from './pages/MovimentoCaixa';
import RelatorioMovimentoCaixaPrint from './pages/RelatorioMovimentoCaixaPrint';
import RelatorioNumerariosPrint from './pages/RelatorioNumerariosPrint';

function App() {
  return (
    <BrowserRouter>
      <EmpresaProvider>
        <Routes>
          <Route path="/" element={<Login />} />

          {/* ROTAS DE IMPRESSÃO */}
          <Route path="/print/etiquetas" element={<OperacaoEmpresa impressao etiquetas><EtiquetasPrint /></OperacaoEmpresa>} />
          <Route path="/print/diario" element={<OperacaoEmpresa impressao><RelatorioDiarioPrint /></OperacaoEmpresa>} />
          <Route path="/print/periodo" element={<OperacaoEmpresa impressao><RelatorioPeriodoPrint /></OperacaoEmpresa>} />
          <Route path="/print/fornecedor" element={<OperacaoEmpresa impressao><RelatorioFornecedorPrint /></OperacaoEmpresa>} />
          <Route path="/print/dre" element={<OperacaoEmpresa impressao><RelatorioDrePrint /></OperacaoEmpresa>} />
          <Route path="/print/despesas-cc" element={<OperacaoEmpresa impressao><RelatorioDespesasCentroCustoPrint /></OperacaoEmpresa>} />
          <Route path="/print/despesas-fornecedor" element={<OperacaoEmpresa impressao><RelatorioDespesasFornecedorPrint /></OperacaoEmpresa>} />
          <Route path="/print/evolucao-conta" element={<OperacaoEmpresa impressao><RelatorioEvolucaoContaPrint /></OperacaoEmpresa>} />
          <Route path="/print/movimento-caixa" element={<OperacaoEmpresa impressao><RelatorioMovimentoCaixaPrint /></OperacaoEmpresa>} />
          <Route path="/print/controle-numerarios" element={<OperacaoEmpresa impressao><RelatorioNumerariosPrint /></OperacaoEmpresa>} />

          {/* ROTAS DO SISTEMA (COM SIDEBAR) */}
          <Route path="/dashboard" element={<MainLayout><Dashboard /></MainLayout>} />
          <Route path="/contas-a-pagar" element={<MainLayout><ContasPagar /></MainLayout>} />
          <Route path="/movimento-caixa" element={<MainLayout><MovimentoCaixa /></MainLayout>} />
          <Route path="/incluir" element={<MainLayout><IncluirLancamento /></MainLayout>} />
          <Route path="/listagem" element={<MainLayout><Listagem /></MainLayout>} />
          <Route path="/despesas" element={<MainLayout><Despesas /></MainLayout>} />
          <Route path="/conciliacao" element={<MainLayout><ConciliacaoV2 /></MainLayout>} />
          <Route path="/conciliacao-v2" element={<Navigate to="/conciliacao" replace />} />
          <Route path="/empresas" element={<MainLayout operacional={false}><EmpresasAdmin /></MainLayout>} />
          <Route path="/usuarios" element={<MainLayout operacional={false}><UsuariosAdmin /></MainLayout>} />
          <Route path="/relatorios" element={<MainLayout><Relatorios /></MainLayout>} />
          <Route path="/etiquetas" element={<MainLayout><Etiquetas /></MainLayout>} />
          <Route path="/tarefas" element={<MainLayout><Tarefas /></MainLayout>} />
          <Route path="/calculadoras" element={<MainLayout operacional={false}><Calculadoras /></MainLayout>} />
          <Route path="/grupos" element={<MainLayout><Grupos /></MainLayout>} />

          {/* ROTA DE PLANOS */}
          <Route path="/planos" element={<Planos />} />
        </Routes>
      </EmpresaProvider>
    </BrowserRouter>
  );
}

export default App;
