import { h } from 'vue';
import DefaultTheme from 'vitepress/theme';
import './style.css';

// The drawing at the top of the README, shown beside the title of the start page
const fortlet = String.raw`
                 |>
                 |
   _   _   _     |     _   _   _
  | |_| |_| |    |    | |_| |_| |
  |         |_   _   _|         |
  |   []    | |_| |_| |   []    |
  |         |   ___   |         |
  |   []    |  /|||\  |   []    |
  |         |  |||||  |         |
 _|_________|__|||||__|_________|_
`.slice(1, -1);

export default {
  extends: DefaultTheme,
  Layout: () => h(DefaultTheme.Layout, null, {
    'home-hero-image': () => h('pre', { class: 'fortlet', role: 'img', 'aria-label': 'Drawing of a small fort with two towers, a gate and a flag' }, fortlet)
  })
};
