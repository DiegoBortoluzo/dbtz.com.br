// toques: [{ id, em }] em ordem de horário. Mesmo horário = mesma posição.
export function classificar(toques) {
  return toques.map((t) => ({
    id: t.id,
    posicao: toques.findIndex((x) => x.em === t.em) + 1,
    atraso: (t.em - toques[0].em) / 1000,
  }))
}

export const formatarAtraso = (s) => `+${s.toFixed(2).replace('.', ',')} s`
