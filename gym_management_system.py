# gym_management_system.py

import sys
import os
import datetime
import pandas as pd
from PyQt6.QtWidgets import (
    QApplication, QMainWindow, QLabel, QLineEdit, QPushButton, QVBoxLayout, 
    QHBoxLayout, QWidget, QTableView, QHeaderView, QComboBox, QTextEdit, QMessageBox, QTabWidget, QFormLayout
)
from PyQt6.QtGui import QFont, QIntValidator
from PyQt6.QtCore import Qt, QAbstractTableModel

class GymManagementSystem(QMainWindow):
    def __init__(self):
        super().__init__()

        self.setWindowTitle("Gym Management System")
        self.setGeometry(100, 100, 1200, 700)

        # Define a color scheme
        self.bg_color = "#FFFFE0"  # Light yellow background
        self.text_color = "#000000"  # Black text
        self.button_color = "#FFD700"  # Golden yellow buttons
        self.button_text_color = "#000000"  # Black button text
        self.accent_color = "#FFA500"  # Orange for hover effects

        # Custom font
        self.customFont = QFont("Arial", 12)

        # Variables for data handling
        self.members = []
        self.member_ids = {}
        self.attendance_df = pd.DataFrame(columns=['ID', 'Date', 'Time'])

        # Setup the UI
        self.initUI()

        # Load data
        self.read_members_from_excel()
        self.load_members()

    def initUI(self):
        # Main Layout
        main_layout = QVBoxLayout()

        # Tab Widget
        self.tabs = QTabWidget()
        self.tab_members = QWidget()
        self.tab_attendance = QWidget()
        self.tabs.addTab(self.tab_members, "Members")
        self.tabs.addTab(self.tab_attendance, "Attendance")

        # Members Tab Layout
        self.tab_members.layout = QVBoxLayout()
        self.tab_members.setLayout(self.tab_members.layout)

        # Attendance Tab Layout
        self.tab_attendance.layout = QVBoxLayout()
        self.tab_attendance.setLayout(self.tab_attendance.layout)

        # Members Table
        self.members_table = QTableView()
        self.members_table.setStyleSheet("background-color: white; color: black; gridline-color: gray;")
        self.tab_members.layout.addWidget(self.members_table)
        self.members_table.clicked.connect(self.on_member_select)

        # Add Member Form
        form_layout = QFormLayout()
        self.id_input = QLineEdit()
        self.id_input.setStyleSheet("background-color: white; color: black;")
        self.name_input = QLineEdit()
        self.name_input.setStyleSheet("background-color: white; color: black;")
        self.phone_input = QLineEdit()
        self.phone_input.setStyleSheet("background-color: white; color: black;")
        self.membership_input = QComboBox()
        self.membership_input.setStyleSheet("background-color: white; color: black;")
        self.membership_input.addItems([
            "1 - Year Subscription",
            "6 - Month Subscription",
            "3 - Month Subscription",
            "2 - Month Subscription",
            "1 - Month Subscription",
            "15 Days Subscription",
            "7 Days Subscription",
            "1 Day Subscription"
        ])
        self.notes_input = QTextEdit()
        self.notes_input.setStyleSheet("background-color: white; color: black;")

        # Set QLabel styles
        label_style = f"color: {self.text_color};"
        id_label = QLabel("ID:")
        id_label.setStyleSheet(label_style)
        name_label = QLabel("Name:")
        name_label.setStyleSheet(label_style)
        phone_label = QLabel("Phone:")
        phone_label.setStyleSheet(label_style)
        membership_plan_label = QLabel("Membership Plan:")
        membership_plan_label.setStyleSheet(label_style)
        notes_label = QLabel("Notes:")
        notes_label.setStyleSheet(label_style)

        form_layout.addRow(id_label, self.id_input)
        form_layout.addRow(name_label, self.name_input)
        form_layout.addRow(phone_label, self.phone_input)
        form_layout.addRow(membership_plan_label, self.membership_input)
        form_layout.addRow(notes_label, self.notes_input)

        self.tab_members.layout.addLayout(form_layout)

        # Add/Update/Delete Buttons
        button_layout = QHBoxLayout()
        add_button = QPushButton("Add Member")
        update_button = QPushButton("Update Member")
        delete_button = QPushButton("Delete Member")
        clear_button = QPushButton("Clear Form")

        buttons = [add_button, update_button, delete_button, clear_button]
        for button in buttons:
            button.setStyleSheet(f"""
                QPushButton {{
                    background-color: {self.button_color};
                    color: {self.button_text_color};
                    border: 2px solid {self.button_color};
                    padding: 5px 10px;
                }}
                QPushButton:hover {{
                    background-color: {self.accent_color};
                    border-color: {self.accent_color};
                }}
            """)

        add_button.clicked.connect(self.add_member)
        update_button.clicked.connect(self.update_member)
        delete_button.clicked.connect(self.delete_member)
        clear_button.clicked.connect(self.clear_form)

        button_layout.addWidget(add_button)
        button_layout.addWidget(update_button)
        button_layout.addWidget(delete_button)
        button_layout.addWidget(clear_button)

        self.tab_members.layout.addLayout(button_layout)

        # Attendance Table
        self.attendance_table = QTableView()
        self.attendance_table.setStyleSheet("background-color: white; color: black; gridline-color: gray;")
        self.tab_attendance.layout.addWidget(self.attendance_table)

        # Mark Attendance Widgets
        attendance_layout = QHBoxLayout()
        self.attendance_id_input = QLineEdit()
        self.attendance_id_input.setStyleSheet("background-color: white; color: black;")
        mark_button = QPushButton("Mark Attendance")
        mark_button.setStyleSheet(f"""
            QPushButton {{
                background-color: {self.button_color};
                color: #000000;
                border: 2px solid {self.button_color};
                padding: 5px 10px;
            }}
            QPushButton:hover {{
                background-color: {self.accent_color};
                border-color: {self.accent_color};
            }}
        """)
        mark_button.clicked.connect(lambda: self.update_attendance(self.attendance_id_input.text()))

        attendance_layout.addWidget(QLabel("Member ID:", self))
        attendance_layout.addWidget(self.attendance_id_input)
        attendance_layout.addWidget(mark_button)

        self.tab_attendance.layout.addLayout(attendance_layout)

        # Set the central widget
        container = QWidget()
        container.setLayout(main_layout)
        main_layout.addWidget(self.tabs)
        self.setCentralWidget(container)

        self.setStyleSheet(f"background-color: {self.bg_color}; color: #000000;")

    def read_members_from_excel(self):
        file_path = 'members.xlsx'
        if not os.path.exists(file_path):
            df = pd.DataFrame(columns=['ID', 'Name', 'Phone Number', 'Membership Plan', 'Notes'])
            df.to_excel(file_path, index=False)
        else:
            df = pd.read_excel(file_path)
            if 'ID' not in df.columns:
                raise ValueError("The 'ID' column is missing from the Excel file.")
            for _, row in df.iterrows():
                self.members.append(row.to_dict())
        self.refresh_members_table()

    def save_members_to_excel(self):
        df = pd.DataFrame(self.members)
        try:
            df.to_excel('members.xlsx', index=False)
        except Exception as e:
            QMessageBox.critical(self, "Error", f"Failed to save members to Excel. Error: {str(e)}")

    def refresh_members_table(self):
        model = MembersTableModel(self.members)
        self.members_table.setModel(model)
        self.members_table.horizontalHeader().setSectionResizeMode(QHeaderView.ResizeMode.Stretch)

    def refresh_attendance_table(self):
        if os.path.exists('attendance.xlsx'):
            self.attendance_df = pd.read_excel('attendance.xlsx')
        else:
            self.attendance_df = pd.DataFrame(columns=['ID', 'Name', 'Date', 'Time'])
            self.attendance_df.to_excel('attendance.xlsx', index=False)
        model = AttendanceTableModel(self.attendance_df)
        self.attendance_table.setModel(model)
        self.attendance_table.horizontalHeader().setSectionResizeMode(QHeaderView.ResizeMode.Stretch)

    def update_attendance(self, member_id):
        member_record = next((member for member in self.members if str(member['ID']) == member_id), None)
        if not member_record:
            QMessageBox.critical(self, "Error", "This member is not in the gym.")
            return
        member_name = member_record['Name']
        current_date = datetime.datetime.now().strftime("%Y-%m-%d")
        current_time = datetime.datetime.now().strftime("%H:%M:%S")
        new_entry = pd.DataFrame({'ID': [member_id], 'Name': [member_name], 'Date': [current_date], 'Time': [current_time]})
        self.attendance_df = pd.concat([self.attendance_df, new_entry], ignore_index=True)
        self.attendance_df.to_excel('attendance.xlsx', index=False)
        self.refresh_attendance_table()

    def add_member(self):
        member_id = self.id_input.text()
        name = self.name_input.text()
        phone_number = self.phone_input.text()
        membership_plan = self.membership_input.currentText()
        notes = self.notes_input.toPlainText()

        if not member_id or not name or not phone_number or not membership_plan:
            QMessageBox.critical(self, "Error", "All fields are required except notes.")
            return

        if member_id in self.member_ids:
            QMessageBox.critical(self, "Error", "A member with this ID already exists.")
            return

        new_member = {
            'ID': member_id,
            'Name': name,
            'Phone Number': phone_number,
            'Membership Plan': membership_plan,
            'Notes': notes,
        }
        self.members.append(new_member)
        self.member_ids[member_id] = new_member
        self.refresh_members_table()
        self.save_members_to_excel()

    def update_member(self):
        selected_row = self.members_table.currentIndex().row()
        if selected_row < 0:
            QMessageBox.critical(self, "Error", "No member selected.")
            return

        member_id = self.id_input.text()
        name = self.name_input.text()
        phone_number = self.phone_input.text()
        membership_plan = self.membership_input.currentText()
        notes = self.notes_input.toPlainText()

        # Find the member and update their details
        for member in self.members:
            if str(member['ID']) == member_id:
                member['Name'] = name
                member['Phone Number'] = phone_number
                member['Membership Plan'] = membership_plan
                member['Notes'] = notes
                break

        self.refresh_members_table()
        self.save_members_to_excel()
        QMessageBox.information(self, "Update Successful", f"The member with ID {member_id} has been updated.")

    def delete_member(self):
        selected_row = self.members_table.currentIndex().row()
        if selected_row < 0:
            QMessageBox.critical(self, "Error", "No member selected.")
            return

        member_id = self.members[selected_row]['ID']
        response = QMessageBox.question(self, "Confirm Delete", f"Are you sure you want to delete member with ID {member_id}?", QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No)
        if response == QMessageBox.StandardButton.Yes:
            del self.members[selected_row]
            self.member_ids.pop(member_id, None)
            self.refresh_members_table()
            self.save_members_to_excel()

    def clear_form(self):
        self.id_input.clear()
        self.name_input.clear()
        self.phone_input.clear()
        self.membership_input.setCurrentIndex(0)
        self.notes_input.clear()
        self.refresh_members_table()

    def on_member_select(self, index):
        selected_row = index.row()
        member = self.members[selected_row]
        self.id_input.setText(str(member['ID']))
        self.name_input.setText(member['Name'])
        self.phone_input.setText(str(member['Phone Number']))  # Convert phone number to string
        self.membership_input.setCurrentText(member['Membership Plan'])
        self.notes_input.setPlainText(member['Notes'])

    def validate_id(self):
        validator = QIntValidator(0, 999999)
        return validator

    def validate_phone_number(self):
        def validate(action, index, value_if_allowed, prior_value, text, validation_type, trigger_type, widget_name):
            if action == '1':
                if not text.isdigit():
                    return False
                if len(value_if_allowed) > 11:
                    return False
                if index == '0' and text != '0':
                    return False
                if index == '1' and text != '1':
                    return False
            return True
        return validate

    def load_members(self):
        self.refresh_members_table()

class MembersTableModel(QAbstractTableModel):
    def __init__(self, data):
        super().__init__()
        self.data = data

    def rowCount(self, parent=None):
        return len(self.data)

    def columnCount(self, parent=None):
        return 5

    def data(self, index, role):
        if role == Qt.ItemDataRole.DisplayRole:
            member = self.data[index.row()]
            column = index.column()
            if column == 0:
                return member['ID']
            elif column == 1:
                return member['Name']
            elif column == 2:
                return member['Phone Number']
            elif column == 3:
                return member['Membership Plan']
            elif column == 4:
                return member['Notes']

    def headerData(self, section, orientation, role):
        if role == Qt.ItemDataRole.DisplayRole:
            if orientation == Qt.Orientation.Horizontal:
                headers = ["ID", "Name", "Phone Number", "Membership Plan", "Notes"]
                return headers[section]

class AttendanceTableModel(QAbstractTableModel):
    def __init__(self, data):
        super().__init__()
        self.data = data

    def rowCount(self, parent=None):
        return len(self.data)

    def columnCount(self, parent=None):
        return 4

    def data(self, index, role):
        if role == Qt.ItemDataRole.DisplayRole:
            entry = self.data.iloc[index.row()]
            column = index.column()
            if column == 0:
                return entry['ID']
            elif column == 1:
                return entry['Name']
            elif column == 2:
                return entry['Date']
            elif column == 3:
                return entry['Time']

    def headerData(self, section, orientation, role):
        if role == Qt.ItemDataRole.DisplayRole:
            if orientation == Qt.Orientation.Horizontal:
                headers = ["ID", "Name", "Date", "Time"]
                return headers[section]

if __name__ == '__main__':
    app = QApplication(sys.argv)
    window = GymManagementSystem()
    window.show()
    sys.exit(app.exec())
