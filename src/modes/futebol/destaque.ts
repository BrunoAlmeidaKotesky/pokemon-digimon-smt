// O quadro do autor do gol: uma faixa da cor do time cruza a tela com o personagem grande, o nome dele e riscos de
// velocidade. Entra depois de a bola chegar na rede e sai antes da saída de bola.
import { CORES_TIME, type Time } from '../../futebol/tipos';
import { nivelPara, type Figura } from './figuras';
import { FONTE, reservas, type Medida } from './hud';
import { ondular } from './pano';

const ESPERA = 0.5, DURA = 2.3, ENTRA = 0.28, SAI = 0.22;
/** 0 a 1, passando um pouco do ponto e voltando */
const chega = (p: number) => { const q = Math.min(1, Math.max(0, p)) - 1; return 1 + 2.2 * q ** 3 + 1.2 * q ** 2; };
/** Quanto da faixa aparece `t` segundos depois do gol: 0 = nada. */
export function presenca(t: number): number {
  const u = t - ESPERA;
  return u <= 0 || u >= DURA ? 0 : u < ENTRA ? chega(u / ENTRA) : u > DURA - SAI ? (DURA - u) / SAI : 1;
}

export class Destaque {
  private cena: { fig: () => Figura; nome: string; sub: string; time: Time; t: number } | null = null;
  private readonly riscos = Array.from({ length: 18 }, (_, i) => ({ y: ((i * 0.381966) % 1), v: 0.9 + ((i * 0.27) % 1) * 1.1, l: 0.12 + ((i * 0.53) % 1) * 0.25, g: 1 + (i % 3) }));
  /** a bandeira que cada time desenhou */
  panos: [HTMLCanvasElement | null, HTMLCanvasElement | null] = [null, null];
  mostrar(fig: () => Figura, nome: string, sub: string, time: Time) { this.cena = { fig, nome, sub, time, t: 0 }; }
  esconder() { this.cena = null; }

  desenhar(g: CanvasRenderingContext2D, m: Medida, dt: number, calmo: boolean) {
    const c = this.cena;
    if (!c) return;
    c.t += dt;
    const p = presenca(c.t);
    if (c.t > ESPERA + DURA) { this.cena = null; return; }
    if (!p) return;
    const { S } = m, w = m.w * S, r = reservas(m), util = (m.h - r.baixo) * S, lado = c.time ? -1 : 1;
    const h = Math.min(util * 0.25, 190 * S), y = util * (m.emPe ? 0.68 : 0.76), dx = calmo ? 0 : (1 - p) * w * -lado, torto = h * 0.22;
    g.save();
    if (calmo) g.globalAlpha = p;
    g.translate(dx, 0);
    // faixa torta, com um fio branco em cada borda
    const faixa = (folga: number) => { g.beginPath(); g.moveTo(-w * 0.1, y - h / 2 - folga + torto / 2); g.lineTo(w * 1.1, y - h / 2 - folga - torto / 2); g.lineTo(w * 1.1, y + h / 2 + folga - torto / 2); g.lineTo(-w * 0.1, y + h / 2 + folga + torto / 2); g.closePath(); };
    g.fillStyle = '#ffffff'; faixa(4 * S); g.fill();
    const d = g.createLinearGradient(0, 0, w, 0), cor = CORES_TIME[c.time], escuro = c.time ? '#0d2a66' : '#6b0f1a';
    d.addColorStop(c.time ? 1 : 0, escuro); d.addColorStop(0.5, cor); d.addColorStop(c.time ? 0 : 1, escuro);
    g.fillStyle = d; faixa(0); g.fill();
    g.save(); faixa(0); g.clip();
    if (!calmo) {
      g.strokeStyle = '#ffffff'; g.lineCap = 'round';
      for (const q of this.riscos) {
        const u = (c.t * q.v + q.y * 3) % 1.4, x = (lado > 0 ? 1.2 - u : u - 0.2) * w, yy = y - h / 2 + q.y * h;
        g.globalAlpha = 0.16 + 0.1 * q.g; g.lineWidth = q.g * 1.1 * S;
        g.beginPath(); g.moveTo(x, yy); g.lineTo(x + q.l * w, yy - (torto * q.l) / 1.2); g.stroke();
      }
      g.globalAlpha = 1;
    }
    g.restore();
    // a bandeira do time tremula na ponta da faixa (em pé, pendurada embaixo dela, que falta largura)
    const pano = this.panos[c.time];
    if (pano) {
      const pw = m.emPe ? Math.min(w * 0.5, h * 1.5) : Math.min(w * 0.25, h * 1.6), ph = (pw * 2) / 3;
      const px = m.emPe ? (lado > 0 ? w * 0.95 - pw : w * 0.05) : lado > 0 ? w * 0.975 - pw : w * 0.025, py = m.emPe ? y + h * 0.43 : y - ph * 0.62;
      g.strokeStyle = '#0f1420'; g.lineCap = 'round'; g.lineWidth = 9 * S;
      const mastro = () => { g.beginPath(); g.moveTo(px, py - 8 * S); g.lineTo(px, py + ph * (m.emPe ? 1.15 : 1.35)); g.stroke(); };
      mastro(); g.strokeStyle = '#f3e3b8'; g.lineWidth = 5 * S; mastro();
      ondular(g, pano, px + 2 * S, py, pw, ph, calmo ? 1 : c.t * 7, calmo ? 0.04 : 0.1, 30);
    }
    // o personagem passa da faixa pra cima, e anda um pouco mais que ela
    const fig = c.fig(), fh = Math.min(h * 1.75, ((m.emPe ? 0.44 : 0.3) * w * fig.altura) / fig.largura), fw = (fh * fig.largura) / fig.altura;
    const anda = calmo ? 0 : (c.t - ESPERA) * 9 * S * lado, fx = (lado > 0 ? w * (m.emPe ? 0.25 : 0.22) : w * (m.emPe ? 0.75 : 0.78)) + anda;
    g.drawImage(nivelPara(fig, fh), fx - fw / 2, y + h * 0.5 - fh - torto * 0.1, fw, fh);
    // nome do outro lado
    const tx = lado > 0 ? w * (m.emPe ? 0.49 : 0.37) : w * (m.emPe ? 0.51 : 0.63), max = w * (m.emPe ? 0.48 : pano ? 0.34 : 0.56);
    g.textAlign = lado > 0 ? 'left' : 'right'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const escrever = (s: string, yy: number, t: number, cheio: string) => { g.font = `700 ${t}px ${FONTE}`; g.lineWidth = t * 0.16; g.strokeStyle = '#0f1420'; g.strokeText(s, tx + anda * 0.4, yy, max); g.fillStyle = cheio; g.fillText(s, tx + anda * 0.4, yy, max); };
    escrever(c.nome, y - (c.sub ? h * 0.1 : 0), h * (m.emPe ? 0.27 : 0.36), '#ffffff');
    if (c.sub) escrever(c.sub, y + h * 0.24, h * (m.emPe ? 0.15 : 0.16), '#ffe14d');
    g.restore();
  }
}
