import { useState, useEffect } from 'react';
import { 
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area
} from 'recharts';
import { 
  Fuel, AlertTriangle, History, PlusCircle, Gauge, DollarSign, Cpu, Zap, TrendingUp, Calendar, Beaker
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export default function App() {
  const [dbData, setDbData] = useState<any>(null);
  const [insight, setInsight] = useState<string>("");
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
      setInsights(data.insights || 'Insights indisponíveis');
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
    fetchData();
    const interval = setInterval(fetchData, 30000); // Atualiza a cada 30s
    return () => clearInterval(interval);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch(getApiUrl('/api/abastecimento'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: formData.date,
          odometer: parseFloat(formData.odometer),
          gas_L: parseFloat(formData.gas_L || '0'),
          p_gas: parseFloat(formData.p_gas || '0'),
          eth_L: parseFloat(formData.eth_L || '0'),
          p_eth: parseFloat(formData.p_eth || '0')
        })
      });
      const result = await res.json();
      if (result.error) {
        // Usar uma mensagem visual em vez de alert seria ideal, mas mantemos a lógica por agora
        console.warn(result.error);
        fetchData(); // Atualiza para mostrar dados mesmo se houver erro de validação
      } else {
        // Reset mantendo a data de hoje para o próximo registro
        setFormData({ 
          date: new Date().toISOString().split('T')[0],
          odometer: '', gas_L: '', p_gas: '', eth_L: '', p_eth: '' 
        });
        fetchData();
      }
    } catch (e) {
      console.error("Falha na ligação com o motor de dados:", e);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center text-emerald-400 font-mono">
      <div className="flex flex-col items-center gap-4">
        <Cpu className="animate-spin" />
        <span>A INICIAR MOTOR ANALÍTICO FLEX...</span>
      </div>
    </div>
  );

  const stats = dbData; 
  const records = dbData?.records || [];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 p-4 md:p-8 flex flex-col font-sans selection:bg-emerald-500/30">
      <div className="max-w-7xl mx-auto w-full flex-grow flex flex-col space-y-6">
        
        {/* Cabeçalho Técnico */}
        <header className="flex flex-col md:flex-row justify-between items-start md:items-center border-b border-slate-800 pb-6 gap-4">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></div>
              <h1 className="text-2xl font-black tracking-tighter text-white italic uppercase">
                ECODRIVE <span className="text-emerald-500">FLEX-INTELLIGENCE</span>
              </h1>
            </div>
            <p className="text-[10px] text-slate-500 mt-1 uppercase tracking-[0.3em] font-mono">Sistema Híbrido Santarém • v4.0 PRO</p>
          </div>
          <div className="flex gap-4">
             <div className="px-4 py-2 bg-slate-900/50 border border-slate-800 rounded-lg backdrop-blur-sm">
                <p className="text-[9px] text-slate-500 leading-none mb-1 font-bold">DISTÂNCIA TOTAL</p>
                <p className="text-sm font-mono text-emerald-400">{stats?.totals?.distance?.toLocaleString() || 0} KM</p>
             </div>
             <div className="px-4 py-2 bg-slate-900/50 border border-slate-800 rounded-lg backdrop-blur-sm">
                <p className="text-[9px] text-slate-500 leading-none mb-1 font-bold">INVESTIMENTO TOTAL</p>
                <p className="text-sm font-mono text-blue-400">R$ {stats?.totals?.spent?.toFixed(2) || '0.00'}</p>
             </div>
          </div>
        </header>

        {/* Alerta de Anomalia Estatística */}
        {stats?.latest?.is_anomaly && (
          <div className="bg-rose-500/10 border border-rose-500/30 p-4 rounded-xl flex items-center gap-4 animate-pulse shadow-[0_0_30px_rgba(244,63,94,0.1)]">
             <div className="p-2 bg-rose-600 rounded-lg shadow-lg">
                <AlertTriangle className="text-white" size={20} />
             </div>
             <div>
                <h4 className="text-rose-500 font-bold text-xs uppercase tracking-wider">Desvio de Eficiência Detectado</h4>
                <p className="text-rose-200/60 text-[11px]">O consumo atual apresenta um comportamento fora do padrão estatístico (desvio {stats?.latest?.deviation?.toFixed(1)}σ).</p>
             </div>
          </div>
        )}

        {/* Grid Principal */}
        <div className="grid grid-cols-12 gap-6 flex-grow">
          
          {/* Card de Eficiência e Mix */}
          <div className="col-span-12 lg:col-span-4 bg-slate-900 border border-slate-800 rounded-2xl p-6 flex flex-col justify-between overflow-hidden relative group shadow-xl">
            <div className="absolute -top-6 -right-6 opacity-5 group-hover:opacity-10 transition-all group-hover:scale-110 duration-700">
              <Gauge size={200} />
            </div>
            
            <div className="z-10">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest flex items-center gap-2">
                <Zap size={12} className="text-emerald-500" /> Desempenho Atual
              </span>
              <div className="py-8">
                <div className="text-8xl font-black tracking-tighter text-white italic transition-all duration-500 flex items-baseline">
                  {stats?.latest?.efficiency?.toFixed(1) || '0.0'}
                  <span className="text-xl text-emerald-500 font-bold ml-2 not-italic">KM/L</span>
                </div>
                
                <div className="mt-6 space-y-3">
                   <div className="flex items-center justify-between p-3 bg-slate-950/50 rounded-lg border border-slate-800/50">
                      <div className="flex items-center gap-2 text-blue-400 font-mono text-[11px]">
                        <Beaker size={14} /> <span>MIX GASOLINA:</span>
                      </div>
                      <span className="text-sm font-bold text-slate-200">{stats?.latest?.gas_ratio?.toFixed(0)}%</span>
                   </div>
                   <div className="flex items-center justify-between p-3 bg-slate-950/50 rounded-lg border border-slate-800/50">
                      <div className="flex items-center gap-2 text-indigo-400 font-mono text-[11px]">
                        <DollarSign size={14} /> <span>CUSTO POR KM:</span>
                      </div>
                      <span className="text-sm font-bold text-slate-200">R$ {stats?.latest?.ckm?.toFixed(2)}</span>
                   </div>
                </div>
              </div>
            </div>

            <div className="z-10 bg-emerald-500/5 p-4 rounded-xl border border-emerald-500/20 flex gap-3 mt-4">
               <Cpu className="text-emerald-500 shrink-0" size={18} />
               <div>
                  <p className="text-[10px] text-emerald-500 font-black tracking-tighter uppercase mb-1">Gemini AI Engine Insight</p>
                  <p className="text-[11px] text-slate-300 leading-relaxed italic">
                    {insight || "Analisando padrões de combustão para gerar recomendações..."}
                  </p>
               </div>
            </div>
          </div>

          {/* Painel de Inserção Flex */}
          <div className="col-span-12 md:col-span-7 lg:col-span-5 bg-slate-900 border border-emerald-500/10 rounded-2xl p-6 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 left-0 w-1 h-full bg-emerald-500/50"></div>
            <span className="text-[10px] font-bold text-emerald-500 uppercase tracking-widest mb-6 flex items-center gap-2">
              <PlusCircle size={14} /> Commit de Dados Telemetria
            </span>
            
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid grid-cols-2 gap-4">
                <Input label="Data Abastecimento" type="date" value={formData.date} onChange={(v: string) => setFormData({...formData, date: v})} />
                <Input label="Odômetro (km)" placeholder="Ex: 10500" value={formData.odometer} onChange={(v: string) => setFormData({...formData, odometer: v})} />
              </div>

              <div className="p-4 bg-slate-950/50 rounded-xl border border-slate-800 space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-800 pb-2 mb-2">
                   <Fuel size={14} className="text-blue-400" />
                   <span className="text-[9px] font-bold text-blue-400 uppercase tracking-wider">Módulo Gasolina</span>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <Input label="Volume (L)" placeholder="0.00" value={formData.gas_L} onChange={(v: string) => setFormData({...formData, gas_L: v})} />
                  <Input label="Preço Unit. (R$)" placeholder="0.00" value={formData.p_gas} onChange={(v: string) => setFormData({...formData, p_gas: v})} />
                </div>
              </div>

              <div className="p-4 bg-slate-950/50 rounded-xl border border-slate-800 space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-800 pb-2 mb-2">
                   <Fuel size={14} className="text-orange-400" />
                   <span className="text-[9px] font-bold text-orange-400 uppercase tracking-wider">Módulo Etanol</span>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <Input label="Volume (L)" placeholder="0.00" value={formData.eth_L} onChange={(v: string) => setFormData({...formData, eth_L: v})} />
                  <Input label="Preço Unit. (R$)" placeholder="0.00" value={formData.p_eth} onChange={(v: string) => setFormData({...formData, p_eth: v})} />
                </div>
              </div>

              <button 
                disabled={submitting}
                className="w-full py-4 bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-[11px] font-black rounded-xl shadow-xl shadow-emerald-900/20 transition-all disabled:opacity-50 active:scale-[0.98] uppercase tracking-widest"
              >
                {submitting ? 'A PROCESSAR COMMIT...' : 'Registrar Abastecimento'}
              </button>
            </form>
          </div>

          {/* Médias Rápidas */}
          <div className="col-span-12 md:col-span-5 lg:col-span-3 space-y-6">
              <StatCard label="MÉDIA EFICIÊNCIA" value={`${stats?.averages?.efficiency?.toFixed(2) || '0.00'}`} unit="KM/L" color="text-blue-400" />
              <StatCard label="MÉDIA CUSTO/KM" value={`R$ ${stats?.averages?.ckm?.toFixed(2) || '0.00'}`} unit="BRL" color="text-indigo-400" />
              <StatCard label="RATIO MÉDIO MIX" value={`${stats?.averages?.gas_ratio_avg?.toFixed(0) || '0'}`} unit="% GAS" color="text-amber-400" />
          </div>

          {/* Tabela de Persistência */}
          <div className="col-span-12 bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
            <div className="bg-slate-800/30 p-4 flex justify-between items-center px-6">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.3em] flex items-center gap-2">
                <History size={14} /> LOG DE PERSISTÊNCIA (SQLITE3)
              </span>
              <div className="flex gap-2">
                <div className="w-1.5 h-1.5 rounded-full bg-blue-500"></div>
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-500"></div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-950/40 text-slate-500 text-[10px] uppercase font-mono">
                  <tr>
                    <th className="p-5 border-b border-slate-800/50">Data</th>
                    <th className="p-5 border-b border-slate-800/50 text-right">ODO (km)</th>
                    <th className="p-5 border-b border-slate-800/50 text-center text-blue-400">Gasolina (L)</th>
                    <th className="p-5 border-b border-slate-800/50 text-center text-orange-400">Etanol (L)</th>
                    <th className="p-5 border-b border-slate-800/50 text-right">Custo Total</th>
                  </tr>
                </thead>
                <tbody className="text-[11px] font-mono">
                  {records.slice().reverse().map((r: any) => (
                    <tr key={r.id} className="border-b border-slate-800/30 hover:bg-slate-800/50 transition-colors group">
                      <td className="p-5 text-slate-500 font-bold">
                        {format(parseISO(r.date.includes(' ') ? r.date.replace(' ', 'T') : r.date), 'dd MMM yyyy', { locale: ptBR })}
                      </td>
                      <td className="p-5 text-right text-slate-200">{r.odometer.toLocaleString()}</td>
                      <td className="p-5 text-center text-blue-300/70">{r.gasoline_liters?.toFixed(1) || '0.0'}</td>
                      <td className="p-5 text-center text-orange-300/70">{r.ethanol_liters?.toFixed(1) || '0.0'}</td>
                      <td className="p-5 text-right text-slate-400 font-bold">R$ {r.total_cost?.toFixed(2)}</td>
                    </tr>
                  ))}
                  {records.length === 0 && (
                    <tr><td colSpan={5} className="p-10 text-center text-slate-600 italic uppercase tracking-widest text-[10px]">Nenhum registro encontrado no cluster SQLite local.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

        </div>

        {/* Rodapé de Status */}
        <footer className="py-6 flex items-center justify-between text-[9px] font-mono text-slate-600 border-t border-slate-900">
           <div className="flex gap-6 uppercase">
              <span>[KERNEL_ID: FLEX_{Math.random().toString(36).slice(2, 6).toUpperCase()}]</span>
              <span className="flex items-center gap-1"><span className="w-1 h-1 rounded-full bg-emerald-500"></span> ENGINE_STABLE</span>
           </div>
           <div className="flex gap-4 opacity-50">
              <span>PYTHON_PANDAS: READY</span>
              <span>NODE_VITE: LINKED</span>
           </div>
        </footer>

      </div>
    </div>
  );
}

function StatCard({ label, value, unit, color }: { label: string, value: string, unit: string, color: string }) {
  return (
    <div className="bg-slate-900/80 border border-slate-800 p-5 rounded-2xl shadow-lg">
      <p className="text-[9px] font-black text-slate-500 tracking-widest mb-2 uppercase">{label}</p>
      <div className="flex items-baseline gap-2">
        <p className={cn("text-3xl font-black italic tracking-tighter", color)}>{value}</p>
        <span className="text-[10px] text-slate-600 font-bold">{unit}</span>
      </div>
    </div>
  );
}

function Input({ label, value, onChange, type = "number", placeholder = "" }: any) {
  return (
    <div className="space-y-1.5 flex-grow">
      <label className="text-[9px] font-black text-slate-500 uppercase ml-1 tracking-tighter">{label}</label>
      <input 
        type={type} required={type !== "date"}
        placeholder={placeholder}
        className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-emerald-400 font-mono text-xs focus:border-emerald-500/50 outline-none transition-all placeholder:text-slate-800"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}