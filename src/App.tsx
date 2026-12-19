import { useState, useEffect, type FormEvent } from 'react';
import { 
  Fuel, AlertTriangle, History, PlusCircle, DollarSign, Cpu, Zap, Beaker
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function fmtDate(dateValue: string) {
  try {
    const normalized = dateValue.includes(' ') ? dateValue.replace(' ', 'T') : dateValue;
    return format(parseISO(normalized), 'dd MMM yyyy', { locale: ptBR });
  } catch {
    return dateValue;
  }
}

export default function App() {
  const [stats, setStats] = useState<any>(null);
  const [insights, setInsights] = useState<string | null>(null);
  const [insightsSource, setInsightsSource] = useState<'local' | 'gemini'>('local');
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  
  // Estado do formulário expandido para suporte Flex e Data
  const [formData, setFormData] = useState({ 
    date: new Date().toISOString().split('T')[0],
    odometer: '', 
    gas_L: '', 
    p_gas: '',
    eth_L: '',
    p_eth: ''
  });

  // Função auxiliar para construir URLs seguras e evitar erros de parsing em sandbox/blobs
  const getApiUrl = (path: string) => {
    const origin = window.location.origin.startsWith('http') ? window.location.origin : 'http://localhost:3000';
    // Se o caminho já for absoluto (começar com http), retorna ele mesmo
    if (path.startsWith('http')) return path;
    // Garante que não haja barras duplas se o origin terminar em barra
    const cleanOrigin = origin.endsWith('/') ? origin.slice(0, -1) : origin;
    return `${cleanOrigin}${path}`;
  };

  const fetchData = async () => {
    try {
      setLoading(true);
      
      // ÚNICA REQUISIÇÃO: busca stats + insights juntos
      const res = await fetch(getApiUrl('/api/dashboard'));
      
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      
      const data = await res.json();

      // Validação de resposta
      if (!data.available) {
        setStats(null);
        setInsights('Nenhum dado disponível. Registre um abastecimento primeiro.');
        setRecords([]);
        return;
      }

      // Extrai stats, insights e records de UMA ÚNICA resposta
      setStats(data.stats);
      setInsights(typeof data.insights === 'string' ? data.insights : 'Insights indisponíveis');
      setInsightsSource(data.insightsSource === 'gemini' ? 'gemini' : 'local');
      setRecords(data.records || []);

    } catch (error) {
      console.error('[fetchData] Erro:', error);
      setInsights(`Erro ao carregar dashboard: ${(error as Error).message}`);
    } finally {
      setLoading(false);
    }
  };

  // Efeito: chama fetchData ao montar e a cada 30s
  useEffect(() => {
    localStorage.setItem('theme', 'dark');
    document.documentElement.classList.add('dark');
    document.documentElement.style.colorScheme = 'dark';
    fetchData();
    const interval = setInterval(fetchData, 300000); // Atualiza a cada 5 minutos
    return () => clearInterval(interval);
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const odometer = parseFloat(formData.odometer);
      const gasLiters = parseFloat(formData.gas_L || '0');
      const gasPrice = parseFloat(formData.p_gas || '0');
      const ethanolLiters = parseFloat(formData.eth_L || '0');
      const ethanolPrice = parseFloat(formData.p_eth || '0');

      if (!Number.isFinite(odometer) || odometer < 0) {
        alert('Informe uma quilometragem válida.');
        return;
      }

      if (
        ![gasLiters, gasPrice, ethanolLiters, ethanolPrice].every(
          (value) => Number.isFinite(value) && value >= 0,
        )
      ) {
        alert('Informe litros e preços válidos.');
        return;
      }

      if (gasLiters + ethanolLiters <= 0) {
        alert('Informe pelo menos um combustível com volume maior que zero.');
        return;
      }

      const res = await fetch(getApiUrl('/api/abastecimento'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: formData.date,
          odometer,
          gas_L: gasLiters,
          p_gas: gasPrice,
          eth_L: ethanolLiters,
          p_eth: ethanolPrice
        })
      });
      const result = await res.json();
      if (!res.ok) {
        const message = typeof result.error === 'string'
          ? result.error
          : `Falha ao registrar abastecimento (HTTP ${res.status}).`;
        alert(message);
        console.warn('[handleSubmit]', message);
        return;
      }

      // Reset mantendo a data de hoje para o próximo registro
      setFormData({
        date: new Date().toISOString().split('T')[0],
        odometer: '', gas_L: '', p_gas: '', eth_L: '', p_eth: ''
      });
      fetchData();
    } catch (e) {
      console.error("Falha na ligação com o motor de dados:", e);
    } finally {
      setSubmitting(false);
    }
  };
  const handleDelete = async (id: number) => {
    // Confirmação de segurança antes de excluir
    if (!window.confirm('Tem certeza que deseja excluir este registro? Esta ação não pode ser desfeita.')) {
      return;
    }

    try {
      const res = await fetch(getApiUrl(`/api/abastecimento/${id}`), {
        method: 'DELETE'
      });

      const result = await res.json();

      if (result.success) {
        // Recarrega os dados para atualizar a tabela
        fetchData();
      } else {
        alert('Erro ao excluir: ' + result.message);
      }
    } catch (error) {
      console.error('Erro ao excluir registro:', error);
      alert('Falha na conexão com o servidor.');
    }
  };
  if (loading) return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center text-emerald-400">
      <div className="flex flex-col items-center gap-4">
        <Cpu className="animate-spin" />
        <span>Carregando painel...</span>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 p-4 md:p-8 flex flex-col font-sans selection:bg-emerald-500/30">
      <div className="max-w-7xl mx-auto w-full grow flex flex-col space-y-6">
        
        {/* Cabecalho */}
        <header className="flex flex-col md:flex-row justify-between items-start md:items-center border-b border-slate-800 pb-6 gap-4">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-emerald-500"></div>
              <h1 className="text-2xl font-bold tracking-tight text-white uppercase">
                ECODRIVE <span className="text-emerald-500">FLEX</span>
              </h1>
            </div>
          </div>
          <div className="flex gap-3">
             <div className="px-4 py-2 bg-slate-900 border border-slate-800 rounded-lg">
                <p className="text-[10px] text-slate-400 leading-none mb-1">DISTÂNCIA TOTAL</p>
                <p className="text-sm font-mono text-emerald-400">{num(stats?.insight_metrics?.total_distance).toLocaleString()} KM</p>
             </div>
             <div className="px-4 py-2 bg-slate-900 border border-slate-800 rounded-lg">
                <p className="text-[10px] text-slate-400 leading-none mb-1">INVESTIMENTO TOTAL</p>
                <p className="text-sm font-mono text-emerald-400">R$ {num(stats?.insight_metrics?.total_spent).toFixed(2)}</p>
             </div>
          </div>
        </header>

        {/* Alerta de Anomalia Estatística */}
        {stats?.latest?.is_anomaly && (
          <div className="bg-rose-500/10 border border-rose-500/30 p-4 rounded-xl flex items-center gap-4">
             <div className="p-2 bg-rose-600 rounded-lg">
                <AlertTriangle className="text-white" size={20} />
             </div>
             <div>
                <h4 className="text-rose-500 font-bold text-xs uppercase tracking-wider">Desvio de Eficiência Detectado</h4>
                <p className="text-rose-200/60 text-[11px]">O consumo atual apresenta um comportamento fora do padrão estatístico (desvio {stats?.latest?.deviation?.toFixed(1)}σ).</p>
             </div>
          </div>
        )}

        {/* Grid Principal */}
        <div className="grid grid-cols-12 gap-6 grow">
          
          {/* Card de Eficiência e Mix */}
          <div className="col-span-12 lg:col-span-4 bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between">
            
            <div className="z-10">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                <Zap size={12} className="text-emerald-500" /> Desempenho Atual
              </span>
              <div className="py-4">
                <div className="text-6xl font-extrabold tracking-tight text-white flex items-baseline">
                  {num(stats?.latest?.efficiency).toFixed(1)}
                  <span className="text-lg text-emerald-500 font-semibold ml-2">KM/L</span>
                </div>
                
                <div className="mt-4 space-y-2.5">
                   <div className="flex items-center justify-between px-3 py-2.5 bg-slate-950/50 rounded-lg border border-slate-800/50">
                      <div className="flex items-center gap-2 text-slate-300 text-[11px]">
                        <Beaker size={14} className="text-emerald-500" /> <span>PROPORÇÃO GASOLINA</span>
                      </div>
                      <span className="text-sm font-bold text-slate-200">{num(stats?.latest?.gas_ratio).toFixed(0)}%</span>
                   </div>
                   <div className="flex items-center justify-between px-3 py-2.5 bg-slate-950/50 rounded-lg border border-slate-800/50">
                      <div className="flex items-center gap-2 text-slate-300 text-[11px]">
                        <DollarSign size={14} className="text-emerald-500" /> <span>CUSTO POR KM</span>
                      </div>
                      <span className="text-sm font-bold text-slate-200">R$ {num(stats?.latest?.ckm).toFixed(2)}</span>
                   </div>
                </div>
              </div>
            </div>

            <div className="z-10 bg-emerald-500/5 p-3 rounded-xl border border-emerald-500/20 flex gap-3 mt-3">
               <Cpu className="text-emerald-500 shrink-0" size={18} />
               <div>
                  <p className="text-[10px] text-emerald-500 font-semibold uppercase mb-1">
                    {insightsSource === 'gemini' ? 'Insight Gemini' : 'Insight local (sem custo)'}
                  </p>
                  <p className="text-[12px] text-slate-300 leading-relaxed">
                    {insights || "Analisando padrões de combustão para gerar recomendações..."}
                  </p>
               </div>
            </div>
          </div>

          {/* Painel de Inserção Flex */}
          <div className="col-span-12 md:col-span-7 lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-5 relative">
            <div className="absolute top-0 left-0 w-1 h-full bg-emerald-500/50"></div>
            <span className="text-[10px] font-semibold text-emerald-500 uppercase tracking-widest mb-4 flex items-center gap-2">
              <PlusCircle size={14} /> Novo Abastecimento
            </span>
            
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <Input label="Data Abastecimento" type="date" value={formData.date} onChange={(v: string) => setFormData({...formData, date: v})} />
                <Input label="Odômetro (km)" placeholder="Ex: 10500" value={formData.odometer} onChange={(v: string) => setFormData({...formData, odometer: v})} />
              </div>

              <div className="p-3 bg-slate-950/50 rounded-xl border border-slate-800 space-y-3">
                <div className="flex items-center gap-2 border-b border-slate-800 pb-2 mb-2">
                   <Fuel size={14} className="text-blue-400" />
                   <span className="text-[10px] font-medium text-slate-300 uppercase tracking-wider">Gasolina</span>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <Input label="Volume (L)" placeholder="0.00" value={formData.gas_L} onChange={(v: string) => setFormData({...formData, gas_L: v})} />
                  <Input label="Preço Unit. (R$)" placeholder="0.00" value={formData.p_gas} onChange={(v: string) => setFormData({...formData, p_gas: v})} />
                </div>
              </div>

              <div className="p-3 bg-slate-950/50 rounded-xl border border-slate-800 space-y-3">
                <div className="flex items-center gap-2 border-b border-slate-800 pb-2 mb-2">
                   <Fuel size={14} className="text-orange-400" />
                   <span className="text-[10px] font-medium text-slate-300 uppercase tracking-wider">Etanol</span>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <Input label="Volume (L)" placeholder="0.00" value={formData.eth_L} onChange={(v: string) => setFormData({...formData, eth_L: v})} />
                  <Input label="Preço Unit. (R$)" placeholder="0.00" value={formData.p_eth} onChange={(v: string) => setFormData({...formData, p_eth: v})} />
                </div>
              </div>

              <button 
                disabled={submitting}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold rounded-xl transition-all disabled:opacity-50 active:scale-[0.98] uppercase tracking-widest"
              >
                {submitting ? 'Salvando...' : 'Registrar Abastecimento'}
              </button>
            </form>
          </div>

          {/* Médias Rápidas */}
          <div className="col-span-12 md:col-span-5 lg:col-span-3 space-y-4">
              <StatCard label="MÉDIA EFICIÊNCIA" value={`${num(stats?.averages?.efficiency).toFixed(2)}`} unit="KM/L" color="text-emerald-400" />
              <StatCard label="MÉDIA CUSTO/KM" value={`R$ ${num(stats?.averages?.ckm).toFixed(2)}`} unit="BRL" color="text-emerald-400" />
              <StatCard label="DESVIO ATUAL" value={`${num(stats?.latest?.deviation).toFixed(1)}`} unit="σ" color="text-emerald-400" />
              <p className="text-[11px] leading-relaxed text-slate-400 border border-slate-800 rounded-xl p-3 bg-slate-900">
                Desvio atual mostra o quanto o consumo do ultimo abastecimento se afastou da media historica. Quanto maior o valor em sigma (σ), mais fora do padrao.
              </p>
          </div>

          {/* Tabela de Persistência */}
          <div className="col-span-12 bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            <div className="bg-slate-800/30 p-4 flex justify-between items-center px-6">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-[0.2em] flex items-center gap-2">
                <History size={14} /> HISTÓRICO DE ABASTECIMENTOS
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-950/40 text-slate-500 text-[10px] uppercase font-mono">
                  <tr>
                    <th className="px-4 py-3 border-b border-slate-800/50">Data</th>
                    <th className="px-4 py-3 border-b border-slate-800/50 text-right">ODO (km)</th>
                    <th className="px-4 py-3 border-b border-slate-800/50 text-center text-blue-400">Gasolina (L)</th>
                    <th className="px-4 py-3 border-b border-slate-800/50 text-center text-orange-400">Etanol (L)</th>
                    <th className="px-4 py-3 border-b border-slate-800/50 text-right">Custo Total</th>
                  </tr>
                </thead>
                  <tbody className="text-[11px] font-mono">
                  {records.slice().reverse().map((r: any) => (
                    <tr key={r.id} className="border-b border-slate-800/30 hover:bg-slate-800/50 transition-colors group">
                    <td className="px-4 py-3 text-slate-500 font-bold">
                      {fmtDate(String(r.date))}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-200">{r.odometer.toLocaleString()}</td>
                        <td className="px-4 py-3 text-center text-blue-300/70">{num(r.gasoline_liters).toFixed(1)}</td>
                        <td className="px-4 py-3 text-center text-orange-300/70">{num(r.ethanol_liters).toFixed(1)}</td>
                        <td className="px-4 py-3 text-right text-slate-400 font-bold">R$ {num(r.total_cost).toFixed(2)}</td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => handleDelete(r.id)}
                            className="text-[10px] text-rose-400 hover:text-rose-300 hover:underline font-bold uppercase tracking-wider"
                            title="Excluir este registro"
                          >
                            Excluir
                        </button>
                      </td>
                    </tr>
                  ))}  
                  {records.length === 0 && (
                    <tr><td colSpan={6} className="p-8 text-center text-slate-600 italic uppercase tracking-widest text-[10px]">Nenhum registro encontrado no SQLite local.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

        </div>

        <footer className="py-4 text-[11px] text-slate-500 border-t border-slate-900">
          Atualizacao automatica a cada 5 minutos.
        </footer>

      </div>
    </div>
  );
}

function StatCard({ label, value, unit, color }: { label: string, value: string, unit: string, color: string }) {
  return (
    <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
      <p className="text-[10px] font-medium text-slate-400 tracking-widest mb-2 uppercase">{label}</p>
      <div className="flex items-baseline gap-2">
        <p className={cn("text-3xl font-semibold tracking-tight", color)}>{value}</p>
        <span className="text-[10px] text-slate-500 font-medium">{unit}</span>
      </div>
    </div>
  );
}

function Input({ label, value, onChange, type = "number", placeholder = "" }: any) {
  return (
    <div className="space-y-1.5 grow">
      <label className="text-[10px] font-medium text-slate-400 uppercase ml-1 tracking-tight">{label}</label>
      <input 
        type={type} required={type !== "date"}
        placeholder={placeholder}
        className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-emerald-400 font-mono text-xs focus:border-emerald-500/50 outline-none transition-all placeholder:text-slate-700"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}