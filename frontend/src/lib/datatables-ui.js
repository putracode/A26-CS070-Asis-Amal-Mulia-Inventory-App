const icon = (body) =>
  `<svg class="dt-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const icons = {
  download: icon('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>'),
  csv: icon('<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M8 13h8"/><path d="M8 17h5"/>'),
  excel: icon('<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M9 13l6 4"/><path d="M15 13l-6 4"/>'),
  print: icon('<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect width="12" height="8" x="6" y="14"/>'),
  columns: icon('<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="M15 3v18"/>'),
};

/** Shared "Unduh" dropdown + "Kolom" button for Products and Forecast DataTables. */
export function tableToolbarButtons({ fileBase, title, exportOptions }) {
  return [
    {
      extend: "collection",
      text: `${icons.download}<span>Unduh</span>`,
      attr: {
        title: "Unduh data tabel",
        "aria-label": "Unduh data tabel",
        "aria-haspopup": "menu",
      },
      autoClose: true,
      buttons: [
        {
          extend: "csv",
          text: `${icons.csv}<span>CSV (.csv)</span>`,
          filename: fileBase,
          fieldSeparator: ";",
          bom: true,
          exportOptions,
          attr: { title: "Unduh sebagai CSV", "aria-label": "Unduh sebagai CSV" },
        },
        {
          extend: "excel",
          text: `${icons.excel}<span>Excel (.xlsx)</span>`,
          filename: fileBase,
          title,
          exportOptions,
          attr: { title: "Unduh sebagai Excel", "aria-label": "Unduh sebagai Excel" },
        },
        {
          extend: "print",
          text: `${icons.print}<span>Cetak</span>`,
          title,
          exportOptions,
          attr: { title: "Cetak tabel", "aria-label": "Cetak tabel" },
        },
      ],
    },
    {
      extend: "colvis",
      text: `${icons.columns}<span>Kolom</span>`,
      attr: { title: "Atur kolom yang ditampilkan", "aria-label": "Atur kolom yang ditampilkan" },
      columns: ":not(.no-colvis)",
      postfixButtons: ["colvisRestore"],
    },
  ];
}
