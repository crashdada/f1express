import { Moon, Sun, Monitor, Info, Globe, Palette, ShieldCheck } from 'lucide-react';
import { useF1 } from '../context/F1Context';
import F1Logo from '../components/F1Logo';

const SettingsPage = () => {
    const { state, dispatch } = useF1();

    const themeOptions = [
        {
            key: 'light' as const,
            label: '浅色模式',
            icon: Sun,
            active: state.theme === 'light',
            accent: 'text-f1-red',
            ring: 'border-f1-red',
            dot: 'bg-f1-red',
        },
        {
            key: 'dark' as const,
            label: '深色模式',
            icon: Moon,
            active: state.theme === 'dark',
            accent: 'text-blue-500',
            ring: 'border-blue-500',
            dot: 'bg-blue-500',
        },
        {
            key: 'system' as const,
            label: '跟随系统',
            icon: Monitor,
            active: state.theme === 'system',
            accent: 'text-secondary',
            ring: 'border-border',
            dot: 'bg-secondary',
        },
    ];

    const handleThemeChange = (newTheme: 'light' | 'dark' | 'system') => {
        dispatch({ type: 'SET_THEME', payload: newTheme });
    };

    const currentVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'Unknown';

    return (
        <div className="min-h-screen px-4 pb-24 pt-4 bg-bg-primary text-primary animate-fade-in">
            <div className="max-w-md mx-auto relative pt-2">
                <section className="relative overflow-hidden rounded-[32px] px-5 pb-6 pt-5 text-white shadow-2xl bg-slate-900">
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.16),transparent_24%),linear-gradient(145deg,rgba(225,6,0,0.95),rgba(12,17,29,0.92)_54%,rgba(8,12,22,1))]" />
                    <div className="absolute -right-10 top-12 h-40 w-40 rounded-full bg-white/10 blur-3xl" />
                    <div className="relative z-10">
                        <div className="flex items-start justify-end">
                            <div className="rounded-[24px] border border-white/10 bg-black/15 p-3 backdrop-blur-xl">
                                <F1Logo className="w-14 h-auto" />
                            </div>
                        </div>

                        <div className="mt-5 grid grid-cols-2 gap-3">
                            <div className="rounded-[24px] border border-white/10 bg-white/10 p-4 backdrop-blur-xl">
                                <div className="text-[11px] uppercase tracking-[0.24em] text-white/65">Version</div>
                                <div className="mt-2 text-2xl font-black font-orbitron">
                                    v{currentVersion}
                                </div>
                                <div className="mt-1 text-xs text-white/75">当前安装版本</div>
                            </div>
                            <div className="rounded-[24px] border border-white/10 bg-black/15 p-4 backdrop-blur-xl">
                                <div className="text-[11px] uppercase tracking-[0.24em] text-white/65">Platform</div>
                                <div className="mt-2 text-2xl font-black capitalize">
                                    web
                                </div>
                                <div className="mt-1 text-xs text-white/75">当前运行环境</div>
                            </div>
                        </div>
                    </div>
                </section>

                <div className="mt-5 space-y-5">
                    <section className="mobile-surface rounded-[28px] p-4">
                        <div className="mb-4 flex items-center gap-3">
                            <div className="rounded-2xl bg-f1-red/10 p-3 text-f1-red">
                                <Palette size={18} />
                            </div>
                            <div>
                                <h2 className="text-lg font-bold text-primary">外观与主题</h2>
                            </div>
                        </div>
                        <div className="space-y-3">
                            {themeOptions.map((option) => {
                                const Icon = option.icon;
                                return (
                                    <button
                                        key={option.key}
                                        onClick={() => handleThemeChange(option.key)}
                                        className={`flex w-full items-center justify-between rounded-[24px] border p-4 text-left transition-all ${option.active
                                            ? `${option.ring} bg-bg-secondary/90 shadow-lg`
                                            : 'border-border/80 bg-bg-secondary/45 hover:bg-bg-secondary/80'
                                            }`}
                                    >
                                        <div className="flex items-center gap-3">
                                            <div className="rounded-2xl bg-primary/6 p-3">
                                                <Icon size={18} className={option.accent} />
                                            </div>
                                            <span className="font-semibold text-primary">{option.label}</span>
                                        </div>
                                        <div className={`h-3 w-3 rounded-full transition-opacity ${option.dot} ${option.active ? 'opacity-100' : 'opacity-20'}`} />
                                    </button>
                                );
                            })}
                        </div>
                    </section>

                    <section className="mobile-surface rounded-[28px] p-4">
                        <div className="mb-4 flex items-center gap-3">
                            <div className="rounded-2xl bg-f1-red/10 p-3 text-f1-red">
                                <ShieldCheck size={18} />
                            </div>
                            <div>
                                <h2 className="text-lg font-bold text-primary">应用信息</h2>
                            </div>
                        </div>

                        <div className="space-y-3">
                            <div className="rounded-[24px] border border-border/80 bg-bg-secondary/55 p-4">
                                <div className="flex items-center gap-3">
                                    <Info size={18} className="text-secondary" />
                                    <span className="text-sm text-secondary">当前版本</span>
                                </div>
                                <div className="mt-3 text-2xl font-black font-orbitron text-primary">
                                    v{currentVersion}
                                </div>
                            </div>

                            <div className="rounded-[24px] border border-border/80 bg-bg-secondary/55 p-4">
                                <div className="flex items-center gap-3">
                                    <Globe size={18} className="text-secondary" />
                                    <span className="text-sm text-secondary">运行平台</span>
                                </div>
                                <div className="mt-3 text-2xl font-black capitalize text-primary">
                                    Web Browser
                                </div>
                            </div>
                        </div>
                    </section>
                </div>

                <div className="mt-10 mb-8 flex flex-col items-center justify-center opacity-55">
                    <F1Logo className="w-16 h-auto mb-4 grayscale" />
                </div>
            </div>
        </div>
    );
};

export default SettingsPage;
