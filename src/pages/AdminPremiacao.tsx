import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { CategoriaRankingItem, getRelatorioCategoria } from '@/lib/evaluationService';
import { Eye, EyeOff, Maximize, Minimize } from 'lucide-react';

type CategoriaKey = 'finalistica-projeto' | 'estruturante-projeto' | 'finalistica-pratica' | 'estruturante-pratica';

const categorias: { key: CategoriaKey; label: string }[] = [
  { key: 'finalistica-projeto', label: 'Projetos Finalísticos' },
  { key: 'estruturante-projeto', label: 'Projetos Estruturantes' },
  { key: 'finalistica-pratica', label: 'Práticas Finalísticas' },
  { key: 'estruturante-pratica', label: 'Práticas Estruturantes' },
];

const labelPorArea: Record<CategoriaKey, string> = Object.fromEntries(
  categorias.map((c) => [c.key, c.label]),
) as Record<CategoriaKey, string>;

// Estilo de cada colocação no pódio (algarismo grande ao lado do premiado)
const podio = [
  { label: '1º lugar', numeral: 'text-[#760A25]', size: 'clamp(5.5rem, 16vh, 12rem)', row: 'bg-amber-50 border-l-[10px] border-l-amber-500' },
  { label: '2º lugar', numeral: 'text-slate-500', size: 'clamp(4.5rem, 12.5vh, 9.5rem)', row: 'bg-white border-l-[10px] border-l-slate-400' },
  { label: '3º lugar', numeral: 'text-amber-700', size: 'clamp(4.5rem, 12.5vh, 9.5rem)', row: 'bg-white border-l-[10px] border-l-amber-700' },
];

// Estalo de "lança-confetes" sintetizado com Web Audio (sem arquivo de áudio).
// Cada estalo = rajada curta de ruído (o "pá") + um baque grave rápido, com
// posição no estéreo para acompanhar o canhão de cada lado da tela.
function playEstalo() {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);

    const estalo = (when: number, pan: number) => {
      const t = ctx.currentTime + when;
      const out = ctx.createStereoPanner();
      out.pan.value = pan;
      out.connect(master);

      // Ruído com decaimento rápido
      const dur = 0.35;
      const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-(i / ctx.sampleRate) * 28);
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 700;
      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(1, t);
      noise.connect(hp).connect(noiseGain).connect(out);
      noise.start(t);

      // Baque grave
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(180, t);
      osc.frequency.exponentialRampToValueAtTime(45, t + 0.12);
      const oscGain = ctx.createGain();
      oscGain.gain.setValueAtTime(0.0001, t);
      oscGain.gain.exponentialRampToValueAtTime(0.9, t + 0.005);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(oscGain).connect(out);
      osc.start(t);
      osc.stop(t + 0.2);
    };

    estalo(0, -0.6);
    estalo(0.06, 0.6);
    window.setTimeout(() => ctx.close().catch(() => undefined), 1500);
  } catch {
    /* sem áudio disponível: segue só com os confetes */
  }
}

const fmt = (n: number) => (Number.isFinite(n) ? n.toFixed(2).replace('.', ',') : '—');

const AdminPremiacao = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [selectedArea, setSelectedArea] = useState<CategoriaKey | null>(null);
  const [error, setError] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [ranking, setRanking] = useState<CategoriaRankingItem[]>([]);
  const [showResultado, setShowResultado] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Ranking oficial já vem ordenado pelo serviço (regra do edital); só os 3 primeiros importam aqui
  const top3 = useMemo(() => ranking.slice(0, 3), [ranking]);

  // Antes da revelação, os finalistas aparecem em ordem alfabética para não antecipar o resultado
  const finalistasAlpha = useMemo(
    () =>
      [...top3].sort((a, b) =>
        (a.inscricao.titulo_iniciativa || '').localeCompare(b.inscricao.titulo_iniciativa || '', 'pt-BR', { sensitivity: 'base' }),
      ),
    [top3],
  );

  const triggerConfetti = useCallback(() => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.max(1, Math.floor(window.devicePixelRatio || 1));
    const setSize = () => {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.scale(dpr, dpr);
    };
    setSize();
    canvas.style.position = 'fixed';
    canvas.style.left = '0';
    canvas.style.top = '0';
    canvas.style.pointerEvents = 'none';
    canvas.style.zIndex = '9999';
    // Em tela cheia, o navegador só exibe o elemento ampliado e o que está dentro dele;
    // por isso o canvas precisa ser inserido ali, e não no <body>.
    (document.fullscreenElement ?? document.body).appendChild(canvas);
    const colors = ['#e11d48', '#0ea5e9', '#10b981', '#f59e0b', '#6366f1', '#14b8a6'];
    const shapes = ['rect', 'circle', 'triangle'];
    const particles: Array<{
      x: number; y: number; vx: number; vy: number; g: number; size: number;
      color: string; shape: string; rotation: number; vr: number; life: number;
    }> = [];
    const burst = (x: number, y: number, count: number) => {
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 3 + Math.random() * 4;
        const size = 2 + Math.random() * 6;
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 2,
          g: 0.08 + Math.random() * 0.12,
          size,
          color: colors[Math.floor(Math.random() * colors.length)],
          shape: shapes[Math.floor(Math.random() * shapes.length)],
          rotation: Math.random() * Math.PI * 2,
          vr: (Math.random() - 0.5) * 0.1,
          life: 120 + Math.random() * 60,
        });
      }
    };
    const cannon = (x: number, y: number, angle: number, count: number) => {
      for (let i = 0; i < count; i++) {
        const a = angle + (Math.random() - 0.5) * 0.6;
        const speed = 14 + Math.random() * 9;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          g: 0.22 + Math.random() * 0.1,
          size: 5 + Math.random() * 7,
          color: colors[Math.floor(Math.random() * colors.length)],
          shape: shapes[Math.floor(Math.random() * shapes.length)],
          rotation: Math.random() * Math.PI * 2,
          vr: (Math.random() - 0.5) * 0.25,
          life: 220 + Math.random() * 80,
        });
      }
    };
    // Disparo dos dois cantos inferiores em direção ao centro da tela
    cannon(0, window.innerHeight, -Math.PI / 3, 160);
    cannon(window.innerWidth, window.innerHeight, (-2 * Math.PI) / 3, 160);
    burst(window.innerWidth * 0.25, window.innerHeight * 0.2, 80);
    burst(window.innerWidth * 0.5, window.innerHeight * 0.15, 120);
    burst(window.innerWidth * 0.75, window.innerHeight * 0.2, 80);
    const streamCount = 140;
    for (let i = 0; i < streamCount; i++) {
      const x = Math.random() * window.innerWidth;
      particles.push({
        x,
        y: -10,
        vx: (Math.random() - 0.5) * 1.5,
        vy: 2 + Math.random() * 3,
        g: 0.05 + Math.random() * 0.08,
        size: 2 + Math.random() * 5,
        color: colors[Math.floor(Math.random() * colors.length)],
        shape: shapes[Math.floor(Math.random() * shapes.length)],
        rotation: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.08,
        life: 160 + Math.random() * 100,
      });
    }
    let frame = 0;
    let running = true;
    const draw = () => {
      if (!running) return;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      particles.forEach((p) => {
        p.vy += p.g;
        p.x += p.vx;
        p.y += p.vy;
        p.rotation += p.vr;
        p.life -= 1;
        ctx.fillStyle = p.color;
        ctx.strokeStyle = p.color;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        if (p.shape === 'rect') {
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.7);
        } else if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.moveTo(0, -p.size / 2);
          ctx.lineTo(p.size / 2, p.size / 2);
          ctx.lineTo(-p.size / 2, p.size / 2);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      });
      for (let i = particles.length - 1; i >= 0; i--) {
        if (particles[i].life <= 0 || particles[i].y > window.innerHeight + 20) particles.splice(i, 1);
      }
      frame++;
      if (frame < 240 || particles.length > 0) {
        requestAnimationFrame(draw);
      } else {
        running = false;
        canvas.remove();
        window.removeEventListener('resize', setSize);
      }
    };
    window.addEventListener('resize', setSize);
    requestAnimationFrame(draw);
  }, []);

  useEffect(() => {
    const loadCategoria = async () => {
      if (!selectedArea) return;
      try {
        setLoading(true);
        setError('');
        setShowResultado(false);
        const rel = await getRelatorioCategoria(selectedArea);
        if (!rel.success) throw new Error(rel.error || 'Erro ao carregar a categoria.');
        setRanking(rel.data || []);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Erro ao carregar a categoria.');
        setRanking([]);
      } finally {
        setLoading(false);
      }
    };
    loadCategoria();
  }, [selectedArea]);

  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await containerRef.current?.requestFullscreen();
    } catch {
      /* navegador sem suporte: usar F11 */
    }
  };

  const toggleResultado = () => {
    if (loading || top3.length === 0) return;
    const revelando = !showResultado;
    setShowResultado(revelando);
    if (revelando) {
      playEstalo();
      triggerConfetti();
    }
  };

  const linhas = showResultado ? top3 : finalistasAlpha;

  return (
    <div ref={containerRef} className="min-h-screen bg-white flex flex-col text-slate-900">
      {/* Faixa institucional + seleção de categoria */}
      <header className="bg-[#760A25] text-white">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-[3vw] py-3">
          <div className="flex items-center gap-4 mr-auto">
            {/* A logo oficial (vermelho, preto e cinza) some sobre o vinho: exibida sobre plaqueta branca, sem alterar as cores */}
            <div className="bg-white px-3 py-2 rounded-sm shadow-sm ring-1 ring-black/10">
              <img
                src="/logo-mppi.png"
                alt="Ministério Público do Estado do Piauí"
                className="h-9 w-auto object-contain block"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = '/favicon.ico';
                }}
              />
            </div>
            <div className="leading-tight border-l border-white/30 pl-4">
              <div className="text-lg font-bold tracking-wide">Prêmio Melhores Práticas · 10ª Edição</div>
              <div className="text-sm text-white/75">Cerimônia de Premiação</div>
            </div>
          </div>

          <nav className="flex flex-wrap gap-1" aria-label="Categorias">
            {categorias.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                disabled={loading}
                onClick={() => setSelectedArea(key)}
                aria-pressed={selectedArea === key}
                className={`px-3 py-1.5 text-sm font-semibold transition-colors disabled:opacity-60 ${
                  selectedArea === key ? 'bg-white text-[#760A25]' : 'text-white/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Controles discretos do operador */}
          <div className="flex items-center gap-1 text-white/45">
            <button
              type="button"
              onClick={toggleResultado}
              disabled={loading || top3.length === 0}
              title={showResultado ? 'Ocultar resultado' : 'Exibir resultado oficial'}
              aria-label={showResultado ? 'Ocultar resultado' : 'Exibir resultado oficial'}
              className="p-2 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-30"
            >
              {showResultado ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
              aria-label={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
              className="p-2 hover:text-white hover:bg-white/10 transition-colors"
            >
              {isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
            </button>
          </div>
        </div>
        <div className="h-1 bg-amber-400" />
      </header>

      <main className="flex-1 flex flex-col px-[3vw] py-[3vh]">
        {error && (
          <Alert variant="destructive" className="mb-4 rounded-none border-red-300">
            <AlertDescription className="text-base font-medium">{error}</AlertDescription>
          </Alert>
        )}

        {!selectedArea ? (
          <div className="flex-1 flex items-center justify-center text-center">
            <p className="text-3xl font-semibold text-slate-400">Selecione uma categoria</p>
          </div>
        ) : (
          <>
            <div className="mb-[2.5vh]">
              <div className="text-base font-bold uppercase tracking-[0.25em] text-amber-600">
                {showResultado ? 'Resultado oficial' : 'Finalistas'}
              </div>
              <h1 className="text-4xl xl:text-5xl font-extrabold text-[#760A25] leading-tight">
                {labelPorArea[selectedArea]}
              </h1>
            </div>

            {loading ? (
              <div className="flex-1 flex items-center justify-center text-2xl font-medium text-slate-500">Carregando...</div>
            ) : top3.length === 0 ? (
              <div className="flex-1 flex items-center justify-center text-2xl font-medium text-slate-500">
                Nenhum finalista disponível.
              </div>
            ) : (
              <ol className="flex flex-col gap-[1.5vh]">
                  {linhas.map((it, idx) => {
                    const estilo = showResultado ? podio[idx] : null;
                    return (
                      <li
                        key={it.inscricao.id}
                        className={`flex items-center gap-[2.5vw] border border-black/10 px-[2vw] py-[1.2vh] animate-in fade-in duration-500 ${
                          estilo ? estilo.row : 'bg-white border-l-[10px] border-l-[#760A25]/30'
                        }`}
                      >
                        {estilo && (
                          <div
                            className={`shrink-0 w-[1.1ch] text-center font-black tabular-nums leading-[0.85] ${estilo.numeral} animate-in zoom-in-50 duration-700`}
                            style={{ fontSize: estilo.size }}
                            aria-label={estilo.label}
                          >
                            {idx + 1}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          {estilo && (
                            <div className="flex flex-wrap items-center gap-3">
                              <span className="text-lg font-bold uppercase tracking-[0.2em] text-slate-500">{estilo.label}</span>
                              {it.criterio_desempate && it.criterio_desempate !== 'Sem empate' && (
                                <span className="inline-block text-sm bg-amber-100 text-amber-900 px-2 py-0.5 font-semibold border border-amber-300">
                                  Desempate: {it.criterio_desempate}
                                </span>
                              )}
                            </div>
                          )}
                          <div
                            className={`font-bold leading-snug ${
                              estilo && idx === 0 ? 'text-3xl xl:text-4xl text-slate-950' : 'text-2xl xl:text-3xl text-slate-900'
                            }`}
                          >
                            {it.inscricao.titulo_iniciativa}
                          </div>
                          <div className="mt-1 text-lg xl:text-xl text-slate-700">
                            <span className="font-semibold">{it.inscricao.nome_completo}</span>
                            <span className="mx-2 text-slate-300">•</span>
                            <span className="text-slate-600">{it.inscricao.lotacao}</span>
                          </div>
                        </div>
                        {estilo && (
                          <dl className="shrink-0 flex items-stretch divide-x divide-black/10 border-l border-black/10 pl-[1.5vw] text-right animate-in fade-in slide-in-from-right-4 duration-700">
                            <div className="px-[1.2vw]">
                              <dt className="text-xs xl:text-sm font-bold uppercase tracking-wider text-slate-500 whitespace-nowrap">
                                Nota técnica (80%)
                              </dt>
                              <dd className="text-2xl xl:text-3xl font-bold tabular-nums text-slate-900">
                                {fmt(it.nota_tecnica_100 * 0.8)}
                              </dd>
                            </div>
                            <div className="px-[1.2vw]">
                              <dt className="text-xs xl:text-sm font-bold uppercase tracking-wider text-slate-500 whitespace-nowrap">
                                Nota popular (20%)
                              </dt>
                              <dd className="text-2xl xl:text-3xl font-bold tabular-nums text-slate-900">
                                {fmt(it.nota_popular_100 * 0.2)}
                              </dd>
                              <dd className="text-sm xl:text-base font-medium text-slate-500 whitespace-nowrap">
                                {(it.votos_populares ?? 0).toLocaleString('pt-BR')} {it.votos_populares === 1 ? 'voto' : 'votos'}
                              </dd>
                            </div>
                            <div className="pl-[1.2vw]">
                              <dt className="text-xs xl:text-sm font-bold uppercase tracking-wider text-slate-500 whitespace-nowrap">
                                Pontuação final
                              </dt>
                              <dd
                                className={`text-3xl xl:text-5xl font-black tabular-nums ${
                                  idx === 0 ? 'text-[#760A25]' : 'text-slate-900'
                                }`}
                              >
                                {fmt(it.pontuacao_final)}
                              </dd>
                            </div>
                          </dl>
                        )}
                      </li>
                    );
                  })}
                </ol>
            )}
          </>
        )}
      </main>
    </div>
  );
};

export default AdminPremiacao;
