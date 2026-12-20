# Minimal hand-written PDF with a text layer, no dependencies.
import sys
lines = [
 "Rossi Alimentari S.r.l.",
 "Via Roma 1, 20100 Milano - P.IVA 01234567890",
 "Fattura n. 245 del 12/12/2026",
 "Codice Descrizione UM Q.ta Prezzo Importo IVA",
 "A00123 Farina 00 KG 25 0,80 20,00 4%",
 "B0045 Mozzarella fior di latte 2,500 KG 9,60 24,00 4%",
 "C0099 Uova fresche cat. A 30PZ 0,32 9,60 10%",
 "D0010 Latte intero LT 12 1,15 13,80 4%",
 "E0007 Passata di pomodoro 700g NR 12 1,10 13,20 10%",
 "Totale imponibile 80,60",
 "IVA 4,41",
 "Totale fattura 85,01",
]
content = "BT /F1 10 Tf 40 800 Td 14 TL\n" + "".join("(%s) '\n" % l.replace("(", "\\(").replace(")", "\\)") for l in lines) + "ET"
objs = [
 "<< /Type /Catalog /Pages 2 0 R >>",
 "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
 "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
 "<< /Length %d >>\nstream\n%s\nendstream" % (len(content), content),
 "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
]
out = b"%PDF-1.4\n"
offs = []
for i, o in enumerate(objs):
    offs.append(len(out))
    out += ("%d 0 obj\n%s\nendobj\n" % (i + 1, o)).encode("latin-1")
xref = len(out)
out += ("xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1)).encode()
for o in offs:
    out += ("%010d 00000 n \n" % o).encode()
out += ("trailer << /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, xref)).encode()
open(sys.argv[1], "wb").write(out)
