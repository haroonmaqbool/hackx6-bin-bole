// The message the person's own phone sends their family (user.js opens the share menu, the link follows these words).
// It never says what happened. It says where only when the person ticked that, for this one call: a chat message is
// easily passed on, so their place is theirs to give.
// ponytail: the first line keeps a demo from frightening a real family. Take it out only with real dispatch.

// place: { lat, lng } when they ticked "send my place too", else nothing.
function familyMessage(place) {
  const where = place ? `\nمیری جگہ: https://www.google.com/maps?q=${place.lat},${place.lng}\n` : ' ';
  return `ڈیمو ہے، اصل ایمرجنسی نہیں (Demo, not a real emergency)
میں نے مدد مانگی ہے اور مدد منظور ہو گئی ہے۔ ابھی فون پر بات ممکن نہیں۔${where}مدد کہاں تک پہنچی، یہاں دیکھیں:`;
}
