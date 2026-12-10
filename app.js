(function () {
  "use strict";

  /* ---------- Petits outils ---------- */
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " "); // 1250000 -> "1 250 000"
  const num = (v) => { const n = parseFloat(String(v).replace(",", ".")); return isFinite(n) && n > 0 ? n : 0; };
  const qteFr = (q) => String(q).replace(".", ",");
  const pad = (n) => String(n).padStart(2, "0");
  const dateFr = (iso) => { const p = String(iso).split("-"); return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : ""; };
  const hexRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

  /* ---------- Numéro de facture (mémorisé dans le téléphone) ---------- */
  const cle = () => "dernier_numero_" + new Date().getFullYear();
  const lireCompteur = () => { try { return parseInt(localStorage.getItem(cle()), 10) || 0; } catch (e) { return 0; } };
  const ecrireCompteur = (n) => { try { localStorage.setItem(cle(), String(n)); } catch (e) { /* stockage indisponible */ } };
  const prochainNumero = () => `${CONFIG.prefixe}-${new Date().getFullYear()}-${String(lireCompteur() + 1).padStart(4, "0")}`;

  /* ---------- Lignes de la facture ---------- */
  let lignes = [{ nom: "", qte: "", prix: "" }];

  function dessinerLignes() {
    const box = $("lignes");
    box.innerHTML = "";
    lignes.forEach((l) => {
      const row = document.createElement("div");
      row.className = "ligne";
      row.innerHTML =
        `<input class="l-nom" list="poissons" placeholder="Poisson" aria-label="Poisson" value="${esc(l.nom)}">` +
        `<input class="l-qte" type="number" inputmode="decimal" step="0.01" min="0" placeholder="Kg" aria-label="Quantité en kg" value="${esc(l.qte)}">` +
        `<input class="l-prix" type="number" inputmode="numeric" min="0" placeholder="Prix / kg" aria-label="Prix au kilo" value="${esc(l.prix)}">` +
        `<button type="button" class="suppr" aria-label="Supprimer cette ligne">×</button>`;
      row.querySelector(".l-nom").addEventListener("input", (e) => { l.nom = e.target.value; maj(); });
      row.querySelector(".l-qte").addEventListener("input", (e) => { l.qte = e.target.value; maj(); });
      row.querySelector(".l-prix").addEventListener("input", (e) => { l.prix = e.target.value; maj(); });
      row.querySelector(".suppr").addEventListener("click", () => {
        const i = lignes.indexOf(l);
        if (lignes.length > 1) lignes.splice(i, 1); else lignes[0] = { nom: "", qte: "", prix: "" };
        dessinerLignes(); maj();
      });
      box.appendChild(row);
    });
  }

  const lignesValides = () => lignes
    .filter((l) => l.nom.trim() && num(l.qte) && num(l.prix))
    .map((l) => ({ nom: l.nom.trim(), qte: num(l.qte), prix: num(l.prix), montant: Math.round(num(l.qte) * num(l.prix)) }));
  const total = (ls) => ls.reduce((s, l) => s + l.montant, 0);

  /* ---------- Aperçu en direct ---------- */
  function maj() {
    const ls = lignesValides();
    const t = `${fmt(total(ls))} ${CONFIG.devise}`;
    $("totalForm").textContent = t;
    $("fTotal").textContent = t;
    $("fNum").textContent = "N° " + $("numero").value;
    $("fDate").textContent = dateFr($("date").value);
    $("fClient").textContent = $("client").value.trim() || "-";
    $("fClientTel").textContent = $("tel").value.trim();
    $("fLignes").innerHTML = ls.map((l) =>
      `<tr><td>${esc(l.nom)}</td><td>${qteFr(l.qte)}</td><td>${fmt(l.prix)}</td><td>${fmt(l.montant)}</td></tr>`
    ).join("") || `<tr><td colspan="4" style="text-align:center;color:#6b7785">Ajoute un poisson, une quantité et un prix</td></tr>`;
  }

  function messageUtilisateur(texte, erreur) {
    const m = $("message");
    m.textContent = texte;
    m.className = "message" + (erreur ? " erreur" : "");
  }

  /* ---------- Logo (chargé une seule fois, converti pour le PDF) ---------- */
  const logoPromise = new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        c.getContext("2d").drawImage(img, 0, 0);
        resolve({ data: c.toDataURL("image/png"), w: img.naturalWidth, h: img.naturalHeight });
      } catch (e) { resolve(null); } // ouverture directe du fichier : pas de logo dans le PDF
    };
    img.onerror = () => resolve(null);
    img.src = CONFIG.logo;
  });

  /* ---------- Construction du PDF ---------- */
  async function construirePdf(ls) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const [r, g, b] = hexRgb(CONFIG.couleur);
    const e = CONFIG.entreprise;
    const G = 15, D = 195; // marge gauche, bord droit (en mm)

    // En-tête : logo + coordonnées à gauche, "FACTURE" à droite
    const logo = await logoPromise;
    let x = G;
    if (logo) {
      const h = 24, w = Math.min(40, (h * logo.w) / logo.h);
      doc.addImage(logo.data, "PNG", G, 12, w, h);
      x = G + w + 5;
    }
    doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.setTextColor(r, g, b);
    doc.text(e.nom, x, 19);
    doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(70);
    let y = 25;
    [e.telephone, e.adresse, e.infos].filter(Boolean).forEach((s) => { doc.text(s, x, y); y += 5; });

    doc.setFont("helvetica", "bold"); doc.setFontSize(22); doc.setTextColor(r, g, b);
    doc.text("FACTURE", D, 20, { align: "right" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(70);
    doc.text("N° " + $("numero").value, D, 27, { align: "right" });
    doc.text(dateFr($("date").value), D, 32, { align: "right" });
    doc.setDrawColor(r, g, b); doc.setLineWidth(0.7); doc.line(G, 42, D, 42);

    // Client
    doc.setFontSize(9); doc.setTextColor(120); doc.text("FACTURÉ À", G, 52);
    doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(20);
    doc.text($("client").value.trim() || "-", G, 58);
    doc.setFont("helvetica", "normal"); doc.setFontSize(10);
    if ($("tel").value.trim()) doc.text($("tel").value.trim(), G, 63.5);

    // Tableau
    const col = { nom: G + 2, qte: 118, prix: 152, mont: D - 2 };
    y = 76;
    doc.setFillColor(r, g, b); doc.rect(G, y - 6, D - G, 9, "F");
    doc.setFont("helvetica", "bold"); doc.setTextColor(255);
    doc.text("Désignation", col.nom, y);
    doc.text("Qté (kg)", col.qte, y, { align: "right" });
    doc.text("Prix / kg", col.prix, y, { align: "right" });
    doc.text("Montant", col.mont, y, { align: "right" });
    y += 9;
    doc.setFont("helvetica", "normal"); doc.setTextColor(20);
    ls.forEach((l, i) => {
      if (y > 262) { doc.addPage(); y = 20; }
      if (i % 2 === 0) { doc.setFillColor(243, 246, 249); doc.rect(G, y - 5.5, D - G, 8, "F"); }
      doc.text(l.nom.slice(0, 36), col.nom, y);
      doc.text(qteFr(l.qte), col.qte, y, { align: "right" });
      doc.text(fmt(l.prix), col.prix, y, { align: "right" });
      doc.text(fmt(l.montant), col.mont, y, { align: "right" });
      y += 8;
    });

    // Total
    y += 6;
    if (y > 262) { doc.addPage(); y = 25; }
    doc.setFillColor(r, g, b); doc.rect(105, y - 6, D - 105, 11, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(255);
    doc.text("TOTAL", 109, y + 1);
    doc.text(`${fmt(total(ls))} ${CONFIG.devise}`, D - 3, y + 1, { align: "right" });

    // Pied de page
    doc.setFont("helvetica", "italic"); doc.setFontSize(10); doc.setTextColor(120);
    doc.text(CONFIG.pied, 105, 288, { align: "center" });
    return doc;
  }

  /* ---------- Génération, partage, téléchargement ---------- */
  function terminer(numero) {
    const m = numero.match(/(\d+)\s*$/);
    if (m) ecrireCompteur(Math.max(lireCompteur(), parseInt(m[1], 10)));
    lignes = [{ nom: "", qte: "", prix: "" }];
    $("client").value = ""; $("tel").value = "";
    $("numero").value = prochainNumero();
    dessinerLignes(); maj();
    messageUtilisateur(`Facture ${numero} prête. Le formulaire est vide pour la suivante.`);
  }

  async function generer(partager) {
    const ls = lignesValides();
    if (!$("client").value.trim()) return messageUtilisateur("Écris le nom du client.", true);
    if (!ls.length) return messageUtilisateur("Ajoute au moins un poisson avec sa quantité et son prix.", true);
    if (!window.jspdf) return messageUtilisateur("La bibliothèque PDF n'est pas chargée (vérifie la connexion internet).", true);

    const numero = $("numero").value.trim() || prochainNumero();
    const nomFichier = `Facture-${numero}.pdf`.replace(/[^\w.-]+/g, "-");
    const doc = await construirePdf(ls);

    if (partager) {
      const fichier = new File([doc.output("blob")], nomFichier, { type: "application/pdf" });
      if (navigator.canShare && navigator.canShare({ files: [fichier] })) {
        try { await navigator.share({ files: [fichier], title: nomFichier }); terminer(numero); }
        catch (err) {
          if (err && err.name === "AbortError") return messageUtilisateur("Partage annulé : rien n'a été enregistré.");
          doc.save(nomFichier); terminer(numero);
        }
        return;
      }
      messageUtilisateur("Partage indisponible sur cet appareil : le PDF est téléchargé à la place.");
    }
    doc.save(nomFichier);
    terminer(numero);
  }

  /* ---------- Démarrage ---------- */
  function init() {
    const e = CONFIG.entreprise;
    document.documentElement.style.setProperty("--c", CONFIG.couleur);
    $("fNom").textContent = e.nom; $("fTel").textContent = e.telephone;
    $("fAdr").textContent = e.adresse; $("fInfos").textContent = e.infos || "";
    $("fPied").textContent = CONFIG.pied;
    const logo = $("fLogo");
    logo.onerror = () => { logo.style.display = "none"; };
    logo.src = CONFIG.logo;
    $("poissons").innerHTML = CONFIG.poissons.map((p) => `<option value="${esc(p)}">`).join("");

    const d = new Date();
    $("date").value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    $("numero").value = prochainNumero();

    ["numero", "date", "client", "tel"].forEach((id) => $(id).addEventListener("input", maj));
    $("ajouter").addEventListener("click", () => { lignes.push({ nom: "", qte: "", prix: "" }); dessinerLignes(); maj(); });
    $("partager").addEventListener("click", () => generer(true));
    $("telecharger").addEventListener("click", () => generer(false));
    dessinerLignes(); maj();
  }

  init();
})();
