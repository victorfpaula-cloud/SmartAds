"use client";

import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

const inteiro = (n: number) => Math.round(n).toLocaleString("pt-BR");

/** Barras do alcance por dia. Arquivo próprio para a biblioteca de gráficos só carregar quando a tela precisa. */
export default function GraficoAlcancePorDia({ serie }: { serie: { rotulo: string; alcance: number }[] }) {
  return (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={serie}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,136,170,0.22)" vertical={false} />
                <XAxis dataKey="rotulo" tick={{ fill: "#6b7396", fontSize: 10 }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                <YAxis tick={{ fill: "#6b7396", fontSize: 10 }} axisLine={false} tickLine={false} width={40} />
                <Tooltip
                  cursor={{ fill: "rgba(128,136,170,0.12)" }}
                  contentStyle={{ background: "rgb(var(--ink-850))", border: "1px solid rgba(128,136,170,0.3)", color: "rgb(var(--n-200))", borderRadius: 8, fontSize: 12 }}
                  formatter={(v: number) => [inteiro(v), "Alcance"]}
                />
                <Bar dataKey="alcance" fill="#818cf8" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
  );
}
