/** For the ref of an <img> that comes in several sizes, in place of src, srcSet and sizes: gives it
 *  them once it is on the page, before anything is painted. Chromium keeps a picture with a srcset
 *  that never got there, with the whole page around it, and React throws such pages away whenever a
 *  part is still on its way (https://phib.ro/blog/chromium-image-leak/). */
export default function sizedPicture(src?: string, srcSet?: string, sizes?: string) {
  return (image: HTMLImageElement | null) => {
    if (!image) return;
    const wanted = { sizes: srcSet && sizes, srcset: srcSet, src };
    for (const [name, value] of Object.entries(wanted)) {
      if (!value) image.removeAttribute(name);
      else if (image.getAttribute(name) !== value) image.setAttribute(name, value);
    }
  };
}
