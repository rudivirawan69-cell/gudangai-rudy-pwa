const MEMORY_PATTERN = /\b(memori|memory|catatan)\b/i;
const MEMORY_LOCATION_PATTERN = /\b(di mana|dimana|menyimpan|disimpan|tersimpan|simpan|database|supabase)\b/i;
const CONVERSATION_PATTERN = /\b(percakapan|obrolan|riwayat chat|chat ini)\b/i;
const RETENTION_PATTERN = /\b(ingat|mengingat|tersimpan|disimpan|simpan|ingat kembali|kemudian hari|sesi berikutnya)\b/i;
const LEARNING_PATTERN = /\b(belajar otomatis|belajar sendiri|algoritma pembelajaran|melatih|dilatih|training|berkembang|mengembangkan kemampuan)\b/i;
const SKILL_PATTERN = /\b(skill|kemampuan|fitur)\b/i;
const SKILL_QUESTION_PATTERN = /\b(apa|mana|yang|bisa|dapat|kuasai|tersedia|mampu|lakukan)\b/i;

export function getAgentRealityReply(message, skills = []) {
  const text = String(message || '').trim();
  if (!text || text.length > 2000) return null;

  if (MEMORY_PATTERN.test(text) && MEMORY_LOCATION_PATTERN.test(text)) {
    return 'Catatan memori Rubee disimpan di tabel agent_memories pada Supabase, terpisah per akun melalui kebijakan akses pengguna. Catatan hanya tersimpan jika operator mengisinya dan menekan “Simpan catatan” di panel Memori Pengembangan. Untuk menjawab, aplikasi memuat catatan terbaru dan mengirim paling banyak delapan sebagai konteks; catatan itu referensi, bukan data stok live atau pelatihan model.';
  }

  if (CONVERSATION_PATTERN.test(text) && RETENTION_PATTERN.test(text)) {
    return 'Percakapan tidak disimpan otomatis sebagai memori jangka panjang. Riwayat chat pada halaman ini hanya berada di state halaman; yang tersimpan di Supabase adalah catatan yang operator simpan secara eksplisit lewat panel Memori Pengembangan. Simpan keputusan atau konteks penting sebagai catatan agar bisa dipakai pada sesi berikutnya. Catatan memberi konteks, bukan melatih model.';
  }

  if (LEARNING_PATTERN.test(text) && (SKILL_PATTERN.test(text) || /rubee|kemampuan/i.test(text))) {
    return 'Rubee tidak belajar atau mengubah kemampuannya secara otomatis dari percakapan. Skill yang tersedia ditentukan oleh tombol tugas, aturan prompt, dan fungsi backend yang memang dibuat serta diuji. Catatan Supabase dapat memberi konteks pada sesi berikutnya, tetapi bukan pelatihan model. Pengembangan kemampuan yang nyata perlu perubahan kode, tes yang relevan, dan rilis yang disetujui.';
  }

  if (SKILL_PATTERN.test(text) && SKILL_QUESTION_PATTERN.test(text)) {
    const labels = skills.map((skill) => String(skill?.title || '').trim()).filter(Boolean);
    const skillList = labels.length ? labels.join(', ') : 'daftar skill pada halaman AI';
    return `Fitur yang benar-benar tersedia di halaman ini: ${skillList}. Rubee juga dapat membaca data operasional melalui action Worker yang diizinkan dan bersifat read-only. Untuk mutasi, aplikasi hanya dapat menyiapkan draft yang perlu ditinjau operator; agent tidak mengirim transaksi atau PO. Analisis mengikuti data dan sumber yang benar-benar tersedia, bukan belajar otomatis.`;
  }

  return null;
}
