# styles.py

from tkinter import font, ttk

def setup_styles():
    customFont = font.Font(family="Calibri", size=12)  # Calibri font

    style = ttk.Style()
    style.configure("Treeview", font=customFont)
    style.configure("TLabel", font=customFont)
    style.configure("TButton", font=customFont)
    style.configure("TEntry", font=customFont)

    return style
