import Clutter from 'gi://Clutter';
import St from 'gi://St';

// The glass card every widget draws into.
export function createCard(styleClass = 'gd-card') {
    return new St.BoxLayout({
        style_class: styleClass,
        orientation: Clutter.Orientation.VERTICAL,
        reactive: true,
    });
}
