// Tailwind 3 de propósito: o 4 exige Safari 16.4+/Chrome 111+ e deixaria celulares antigos sem estilo.
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: { extend: { colors: { sol: '#ffe600' } } },
}
